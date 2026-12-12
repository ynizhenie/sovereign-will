// Settlers can use a dock's rafts to cross connected water, then return them after their work.

import { GAME_CONFIG } from '../../content/configs/index.js';
import { TILE_SIZE, game, getGridPos, getTileIndex, townHall, worldEpoch } from '../world/index.js';
import { getReachDistanceToResource, getReachSteps, getSettlerBlockedGrid, getSettlerReach, isTileBlockedForSettler, isTownHallFootprintTile } from './pathfinding.js';

/** @typedef {import('../world/types.js').Settler} Settler */
/** @typedef {import('../world/types.js').Point} Point */

let indexedWater = null;
let indexedWaterStamp = '';
let waterByKey = new Map();
let waterComponents = new Map();
let waterShoreTilesByComponent = new Map();
let indexedLandStamp = '';
let landComponents = new Int32Array(0);
let landByWaterComponent = new Map();

const RAFT_SHORE_TRANSITION_SECONDS = 0.35;
const WATER_PATH_CACHE_LIMIT = 2;
const WATER_DIRECTIONS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const LAND_NEIGHBOURS = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]];
const waterPathCache = new Map();

const tileKey = (x, y) => {
  const { gx, gy } = getGridPos(x, y);
  return `${gx},${gy}`;
};
const tileAt = (gx, gy) => ({ x: gx * TILE_SIZE + TILE_SIZE / 2, y: gy * TILE_SIZE + TILE_SIZE / 2 });
const isNecromancerZombie = entity => entity.temporary !== undefined && entity.masterId !== undefined;

function indexWater() {
  const first = game.waterTiles[0], last = game.waterTiles[game.waterTiles.length - 1];
  const stamp = `${game.waterTiles.length}|${first ? `${first.x},${first.y}` : ''}|${last ? `${last.x},${last.y}` : ''}`;
  if (indexedWater === game.waterTiles && indexedWaterStamp === stamp) return;
  indexedWater = game.waterTiles;
  indexedWaterStamp = stamp;
  waterByKey = new Map(game.waterTiles.map(tile => [tileKey(tile.x, tile.y), tile]));
  waterComponents = new Map();
  waterShoreTilesByComponent = new Map();
  waterPathCache.clear();
  let component = 0;
  for (const start of game.waterTiles) {
    const key = tileKey(start.x, start.y);
    if (waterComponents.has(key)) continue;
    component++;
    const queue = [start];
    waterComponents.set(key, component);
    for (let i = 0; i < queue.length; i++) {
      const current = queue[i];
      for (const [dx, dy] of WATER_DIRECTIONS) {
        const next = waterByKey.get(tileKey(current.x + dx * TILE_SIZE, current.y + dy * TILE_SIZE));
        if (!next) continue;
        const nextKey = tileKey(next.x, next.y);
        if (waterComponents.has(nextKey)) continue;
        waterComponents.set(nextKey, component);
        queue.push(next);
      }
    }
  }
  for (const water of game.waterTiles) {
    const component = waterComponents.get(tileKey(water.x, water.y));
    for (const [dx, dy] of WATER_DIRECTIONS) {
      if (waterByKey.has(tileKey(water.x + dx * TILE_SIZE, water.y + dy * TILE_SIZE))) continue;
      let shores = waterShoreTilesByComponent.get(component);
      if (!shores) waterShoreTilesByComponent.set(component, shores = []);
      shores.push(water);
      break;
    }
  }
}

export function waterTileAt(x, y) {
  indexWater();
  return waterByKey.get(tileKey(x, y)) || null;
}

function indexLandComponents() {
  const stamp = `${worldEpoch()}|${getTileIndex().signature}|${game.gameMode}|${game.plagueMode ? 1 : 0}|${indexedWaterStamp}`;
  if (indexedLandStamp === stamp) return;
  indexedLandStamp = stamp;
  const size = game.COLS * game.ROWS;
  const blocked = getSettlerBlockedGrid();
  landComponents = new Int32Array(size);
  const queue = new Int32Array(size);
  let component = 0;
  for (let start = 0; start < size; start++) {
    if (landComponents[start] || blocked[start]) continue;
    const gx = start % game.COLS, gy = (start - gx) / game.COLS;
    component++;
    landComponents[start] = component;
    queue[0] = start;
    let head = 0, tail = 1;
    while (head < tail) {
      const current = queue[head++];
      const x = current % game.COLS, y = (current - x) / game.COLS;
      if (x < game.COLS - 1) {
        const next = current + 1;
        if (!landComponents[next] && !blocked[next]) { landComponents[next] = component; queue[tail++] = next; }
      }
      if (x > 0) {
        const next = current - 1;
        if (!landComponents[next] && !blocked[next]) { landComponents[next] = component; queue[tail++] = next; }
      }
      if (y < game.ROWS - 1) {
        const next = current + game.COLS;
        if (!landComponents[next] && !blocked[next]) { landComponents[next] = component; queue[tail++] = next; }
      }
      if (y > 0) {
        const next = current - game.COLS;
        if (!landComponents[next] && !blocked[next]) { landComponents[next] = component; queue[tail++] = next; }
      }
    }
  }

  landByWaterComponent = new Map();
  for (const water of game.waterTiles) {
    const waterComponent = waterComponents.get(tileKey(water.x, water.y));
    if (!waterComponent) continue;
    let shores = landByWaterComponent.get(waterComponent);
    if (!shores) landByWaterComponent.set(waterComponent, shores = new Set());
    const { gx, gy } = getGridPos(water.x, water.y);
    for (const [dx, dy] of WATER_DIRECTIONS) {
      const landComponent = getLandComponent(gx + dx, gy + dy);
      if (landComponent) shores.add(landComponent);
    }
  }
}

function getLandComponent(gx, gy) {
  if (gx < 0 || gx >= game.COLS || gy < 0 || gy >= game.ROWS) return 0;
  return landComponents[gy * game.COLS + gx];
}

function hallExitTiles() {
  const hall = getGridPos(townHall.x, townHall.y);
  const ring = Math.ceil((townHall.radius + 12) / TILE_SIZE) + 1;
  const exits = [];
  for (let gy = hall.gy - ring; gy <= hall.gy + ring; gy++) {
    for (let gx = hall.gx - ring; gx <= hall.gx + ring; gx++) {
      if (!isTileBlockedForSettler(gx, gy) &&
          WATER_DIRECTIONS.some(([dx, dy]) => isTownHallFootprintTile(gx + dx, gy + dy))) {
        exits.push({ gx, gy });
      }
    }
  }
  return exits;
}

function hasLandComponentNear(point, components) {
  const { gx, gy } = getGridPos(point.x, point.y);
  const matches = (x, y) => {
    const component = getLandComponent(x, y);
    return component && (typeof components === 'number' ? component === components : components.has(component));
  };
  if (LAND_NEIGHBOURS.some(([dx, dy]) => matches(gx + dx, gy + dy))) return true;
  return !game.plagueMode && isTownHallFootprintTile(gx, gy) &&
    hallExitTiles().some(tile => matches(tile.gx, tile.gy));
}

function pointsShareLandComponent(first, second) {
  const a = getGridPos(first.x, first.y);
  const b = getGridPos(second.x, second.y);
  for (const [adx, ady] of LAND_NEIGHBOURS) {
    const component = getLandComponent(a.gx + adx, a.gy + ady);
    if (!component) continue;
    for (const [bdx, bdy] of LAND_NEIGHBOURS) {
      if (getLandComponent(b.gx + bdx, b.gy + bdy) === component) return true;
    }
  }
  return false;
}

function getLandApproach(water, reach) {
  let best = null;
  for (const [dx, dy] of WATER_DIRECTIONS) {
    const gx = Math.floor(water.x / TILE_SIZE) + dx, gy = Math.floor(water.y / TILE_SIZE) + dy;
    if (isTileBlockedForSettler(gx, gy)) continue;
    let steps = Infinity;
    for (const path of Array.isArray(reach) ? reach : [reach]) {
      const distance = getReachSteps(path, gx, gy);
      if (distance >= 0 && distance < steps) steps = distance;
    }
    if (steps < Infinity && (!best || steps < best.steps)) best = { ...tileAt(gx, gy), steps };
  }
  return best;
}

function getTargetReaches(targetX, targetY) {
  const { gx, gy } = getGridPos(targetX, targetY);
  const startTiles = !game.plagueMode && isTownHallFootprintTile(gx, gy) ? hallExitTiles()
    : isTileBlockedForSettler(gx, gy)
    ? [[1, 0], [-1, 0], [0, 1], [0, -1]]
      .map(([dx, dy]) => ({ gx: gx + dx, gy: gy + dy }))
      .filter(tile => !isTileBlockedForSettler(tile.gx, tile.gy))
    : [{ gx, gy }];
  return startTiles.map(tile => getSettlerReach({
    x: tile.gx * TILE_SIZE + TILE_SIZE / 2,
    y: tile.gy * TILE_SIZE + TILE_SIZE / 2
  }, true));
}

function waterPathsFrom(from) {
  indexWater();
  const start = waterByKey.get(tileKey(from.x, from.y));
  if (!start) return null;
  const startKey = tileKey(start.x, start.y);
  const cached = waterPathCache.get(startKey);
  if (cached) {
    waterPathCache.delete(startKey);
    waterPathCache.set(startKey, cached);
    return cached;
  }
  const previous = /** @type {Map<string, string | null>} */ (new Map([[startKey, null]]));
  const distance = new Map([[startKey, 0]]);
  const queue = [{ tile: start, steps: 0 }];
  for (let i = 0; i < queue.length; i++) {
    const { tile: current, steps } = queue[i];
    const currentKey = tileKey(current.x, current.y);
    const nextDistance = steps + 1;
    for (const [dx, dy] of WATER_DIRECTIONS) {
      const next = waterByKey.get(tileKey(current.x + dx * TILE_SIZE, current.y + dy * TILE_SIZE));
      if (!next) continue;
      const key = tileKey(next.x, next.y);
      if (previous.has(key)) continue;
      previous.set(key, currentKey);
      distance.set(key, nextDistance);
      queue.push({ tile: next, steps: nextDistance });
    }
  }
  const routes = { previous, distance };
  waterPathCache.set(startKey, routes);
  if (waterPathCache.size > WATER_PATH_CACHE_LIMIT) {
    const oldestKey = waterPathCache.keys().next().value;
    if (oldestKey !== undefined) waterPathCache.delete(oldestKey);
  }
  return routes;
}

function waterPath(routes, to) {
  if (!routes) return null;
  const goalKey = tileKey(to.x, to.y);
  if (!routes.previous.has(goalKey)) return null;
  const path = [];
  let key = /** @type {string | null} */ (goalKey);
  while (key !== null) {
    path.push(waterByKey.get(key));
    const parent = routes.previous.get(key);
    if (parent === undefined) break;
    key = parent;
  }
  return path.reverse();
}

function hasRaftDismantleOrder(raft) {
  return game.craftOrders.some(order => order.category === 'rafts' && order.id === 'dismantle' && order.raft === raft);
}

function sourceFor(raft, reach) {
  const dock = game.buildings.includes(raft.dock) && raft.dock.type === 'dock' ? raft.dock : null;
  const water = waterByKey.get(tileKey(raft.x, raft.y)) ||
    (dock && dock.pierWater ? waterByKey.get(tileKey(dock.pierWater.x, dock.pierWater.y)) : null);
  if (!water) return null;
  const atDock = dock && dock.pierWater && tileKey(water.x, water.y) === tileKey(dock.pierWater.x, dock.pierWater.y);
  const land = atDock ? getLandApproach({ x: dock.x, y: dock.y }, reach) : getLandApproach(water, reach);
  if (!land) return null;
  return { dock, water, land };
}

export function getRaftApproachPoint(settler, target) {
  indexWater();
  const { gx, gy } = getGridPos(target.x, target.y);
  const reach = getSettlerReach(settler, true);
  const candidates = [];
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const x = (gx + dx) * TILE_SIZE + TILE_SIZE / 2;
    const y = (gy + dy) * TILE_SIZE + TILE_SIZE / 2;
    const next = getGridPos(x, y);
    if (waterByKey.has(tileKey(x, y)) || isTileBlockedForSettler(next.gx, next.gy)) continue;
    const steps = getReachSteps(reach, next.gx, next.gy);
    if (target.type === 'dock' && steps < 0) continue;
    const distance = Math.hypot(x - target.x, y - target.y);
    candidates.push({ x, y, steps, score: distance + Math.max(0, steps) * TILE_SIZE });
  }
  return candidates.sort((a, b) => a.score - b.score)[0] || null;
}

export function getRaftWorkTarget(raft) {
  const dock = raft.dock;
  return dock && game.buildings.includes(dock) && dock.type === 'dock' && dock.pierWater &&
    Math.hypot(raft.x - dock.pierWater.x, raft.y - dock.pierWater.y) <= TILE_SIZE / 2
    ? dock
    : raft;
}

function planRaftTrip(settler, targetX, targetY, preferredRaft = null) {
  indexWater();
  if (!game.rafts.length || !game.waterTiles.length) return null;
  const reach = getSettlerReach(settler, true);
  const targetReach = getTargetReaches(targetX, targetY);
  let best = null;
  for (const raft of game.rafts) {
    if (preferredRaft && raft !== preferredRaft) continue;
    if (!preferredRaft && hasRaftDismantleOrder(raft)) continue;
    if (raft.passenger && raft.passenger !== settler) continue;
    const source = sourceFor(raft, reach);
    if (!source) continue;
    const component = waterComponents.get(tileKey(source.water.x, source.water.y));
    if (!component) continue;
    const routes = waterPathsFrom(source.water);
    if (!routes) continue;
    let shore = null;
    for (const water of waterShoreTilesByComponent.get(component) || []) {
      const waterSteps = routes.distance.get(tileKey(water.x, water.y));
      if (waterSteps === undefined) continue;
      const land = getLandApproach(water, targetReach);
      if (!land) continue;
      const score = source.land.steps + waterSteps + land.steps;
      if (!shore || score < shore.score) shore = { water, land, score };
    }
    if (!shore) continue;
    const route = waterPath(routes, shore.water);
    if (!route) continue;
    const score = shore.score;
    if (!best || score < best.score) best = { raft, source, shore, route, score };
  }
  return best;
}

function planRaftDockReturn(settler, raft, dock, targetX, targetY) {
  if (!game.rafts.includes(raft) || (raft.passenger && raft.passenger !== settler)) return null;
  indexWater();
  const dockWater = dock.pierWater && waterByKey.get(tileKey(dock.pierWater.x, dock.pierWater.y));
  if (!dockWater) return null;
  const reach = getSettlerReach(settler, true);
  const trip = settler.raftTrip;
  const currentWater = waterByKey.get(tileKey(raft.x, raft.y));
  const source = sourceFor(raft, reach) ||
    (settler.onRaft && trip?.raft === raft && trip.stage === 'working' && trip.originLand && currentWater
      ? { dock, water: currentWater, land: trip.originLand }
      : null);
  if (!source) return null;
  const route = waterPath(waterPathsFrom(source.water), dockWater);
  if (!route) return null;
  const targetReach = getTargetReaches(targetX, targetY);
  const land = getLandApproach({ x: dock.x, y: dock.y }, targetReach);
  if (!land) return null;
  return { raft, source, shore: { water: dockWater, land }, route, score: route.length };
}

/** @param {Settler} settler */
function raftCompanions(settler) {
  return game.settlers.filter(pet => pet.raftCompanionId === settler.id);
}

/** @param {Settler} pet */
function releaseRaftCompanion(pet) {
  pet.onRaft = false;
  delete pet.raftCompanionId;
  pet.path = null;
}

/** @param {Settler} settler */
function releaseRaftCompanions(settler) {
  for (const pet of raftCompanions(settler)) releaseRaftCompanion(pet);
}

/** @param {Settler} settler @param {Point} land */
function attachRaftCompanions(settler, land) {
  const { gx, gy } = getGridPos(land.x, land.y);
  for (const pet of game.settlers) {
    if (pet === settler || pet.role !== 'pet' || !['dog', 'beast'].includes(pet.type) ||
        pet.hp <= 0 || pet.isPossessed || pet.raftCompanionId === settler.id ||
        (pet.raftCompanionId != null && pet.raftCompanionId !== settler.id)) continue;
    const keeper = game.settlers
      .filter(o => (o.role === 'soldier' || o.role === 'archer') && !o.leaving && o.hp > 0)
      .reduce((best, candidate) =>
        !best || Math.hypot(candidate.x - pet.x, candidate.y - pet.y) < Math.hypot(best.x - pet.x, best.y - pet.y)
          ? candidate : best, /** @type {Settler | null} */ (null));
    if (keeper !== settler || Math.hypot(settler.x - pet.x, settler.y - pet.y) >= 20 * TILE_SIZE) continue;
    if (getReachSteps(getSettlerReach(pet, true), gx, gy) < 0) continue;
    pet.raftCompanionId = settler.id;
    pet.petSleep = 0;
    pet.petHealing = false;
    pet.petHealHome = null;
    pet.petHealSpot = null;
  }
}

/**
 * @param {Settler} settler
 * @param {{ originLand: Point }} trip
 * @param {number} dt
 * @param {(entity: Settler, x: number, y: number, speed: number, dt: number) => void} walkOnLand
 */
function moveRaftCompanionsToOrigin(settler, trip, dt, walkOnLand) {
  attachRaftCompanions(settler, trip.originLand);
  let ready = true;
  for (const pet of raftCompanions(settler)) {
    if (pet.hp <= 0 || pet.isPossessed) {
      releaseRaftCompanion(pet);
      continue;
    }
    if (Math.hypot(pet.x - trip.originLand.x, pet.y - trip.originLand.y) > 28) {
      walkOnLand(pet, trip.originLand.x, trip.originLand.y, pet.speed, dt);
      if (Math.hypot(pet.x - trip.originLand.x, pet.y - trip.originLand.y) > 28) ready = false;
    }
  }
  return ready;
}

/** @param {Settler} settler */
function syncRaftCompanions(settler) {
  const trip = settler.raftTrip;
  if (!trip) return;
  const sideOffset = 20;
  const angle = Number.isFinite(trip.raft.angle) ? trip.raft.angle : 0;
  for (const pet of raftCompanions(settler)) {
    if (pet.hp <= 0 || pet.isPossessed) {
      releaseRaftCompanion(pet);
      continue;
    }
    const side = pet.id % 2 ? 1 : -1;
    const oldX = pet.x, oldY = pet.y;
    pet.x = settler.x - Math.sin(angle) * sideOffset * side;
    pet.y = settler.y + Math.cos(angle) * sideOffset * side;
    pet.aimVx = pet.x - oldX;
    pet.aimVy = pet.y - oldY;
    pet.onRaft = true;
    pet.path = null;
  }
}

function startRaftTripToWater(settler, targetX, targetY) {
  indexWater();
  const destination = waterByKey.get(tileKey(targetX, targetY));
  if (!destination) return false;
  const reach = getSettlerReach(settler, true);
  let best = null;
  for (const raft of game.rafts) {
    if (hasRaftDismantleOrder(raft) || (raft.passenger && raft.passenger !== settler)) continue;
    const source = sourceFor(raft, reach);
    if (!source) continue;
    const routes = waterPathsFrom(source.water);
    const route = waterPath(routes, destination);
    if (!route) continue;
    const score = source.land.steps + (routes.distance.get(tileKey(destination.x, destination.y)) || 0);
    if (!best || score < best.score) best = { raft, source, route, score };
  }
  if (!best) return false;
  const { raft, source, route } = best;
  raft.passenger = settler;
  raft.currentPassengerId = settler.id;
  settler.raftTrip = {
    raft,
    dock: source.dock,
    originWater: { x: source.water.x, y: source.water.y },
    originLand: { x: source.land.x, y: source.land.y },
    shore: null,
    waterPath: route.map(tile => ({ x: tile.x, y: tile.y })),
    waterIndex: 0,
    stage: 'approach',
    target: { x: targetX, y: targetY },
    waterTarget: true
  };
  attachRaftCompanions(settler, source.land);
  return true;
}

function targetIsOnDockLand(dock, target) {
  if (!dock || !game.buildings.includes(dock) || dock.type !== 'dock') return false;
  const reach = getSettlerReach({ x: dock.x, y: dock.y }, true);
  return getReachDistanceToResource(reach, target) !== Infinity;
}

function targetIsOnTripOriginLand(trip, target) {
  indexLandComponents();
  return pointsShareLandComponent(trip.originLand, target);
}

function targetIsOnSettlerLand(settler, target) {
  indexLandComponents();
  return pointsShareLandComponent(settler, target);
}

export function canReachByRaft(settler, target, ignorePassenger = false) {
  if (settler.role === 'pet' || settler.ghostly || isNecromancerZombie(settler)) return false;
  if (!game.rafts.length || !game.waterTiles.length) return false;
  indexWater();
  indexLandComponents();
  const targetWater = waterByKey.get(tileKey(target.x, target.y));
  if (targetWater) {
    const currentRaft = settler.onRaft && settler.raftTrip && settler.raftTrip.raft;
    const targetComponent = waterComponents.get(tileKey(targetWater.x, targetWater.y));
    const currentWater = currentRaft && nearestWater(currentRaft);
    if (currentWater && targetComponent &&
        waterComponents.get(tileKey(currentWater.x, currentWater.y)) === targetComponent) return true;
    const start = getGridPos(settler.x, settler.y);
    const reach = !game.plagueMode && isTownHallFootprintTile(start.gx, start.gy)
      ? getTargetReaches(settler.x, settler.y)
      : getSettlerReach(settler, true);
    for (const raft of game.rafts) {
      if (hasRaftDismantleOrder(raft) || (!ignorePassenger && raft.passenger && raft.passenger !== settler)) continue;
      // For a planned order, a raft already in use can be collected once it is back at its dock.
      const dock = ignorePassenger && game.buildings.includes(raft.dock) ? raft.dock : null;
      const source = sourceFor(raft, reach) ||
        (dock?.pierWater && sourceFor({ ...raft, ...dock.pierWater }, reach));
      if (!source || waterComponents.get(tileKey(source.water.x, source.water.y)) !== targetComponent) continue;
      const sourceGrid = getGridPos(source.land.x, source.land.y);
      const sourceLand = getLandComponent(sourceGrid.gx, sourceGrid.gy);
      if (sourceLand && hasLandComponentNear(settler, sourceLand)) return true;
    }
    return false;
  }
  const currentRaft = settler.onRaft && settler.raftTrip && settler.raftTrip.raft;
  if (currentRaft) {
    const currentWater = nearestWater(currentRaft);
    const component = currentWater && waterComponents.get(tileKey(currentWater.x, currentWater.y));
    const shores = component && landByWaterComponent.get(component);
    return !!shores && hasLandComponentNear(target, shores);
  }
  for (const raft of game.rafts) {
    if (hasRaftDismantleOrder(raft) || (!ignorePassenger && raft.passenger && raft.passenger !== settler)) continue;
    const water = waterByKey.get(tileKey(raft.x, raft.y)) ||
      (raft.dock && raft.dock.pierWater && waterByKey.get(tileKey(raft.dock.pierWater.x, raft.dock.pierWater.y)));
    const component = water && waterComponents.get(tileKey(water.x, water.y));
    const shores = component && landByWaterComponent.get(component);
    if (shores && hasLandComponentNear(settler, shores) && hasLandComponentNear(target, shores)) return true;
  }
  return false;
}

function startRaftTrip(settler, targetX, targetY, preferredRaft = null) {
  const previousTrip = settler.raftTrip;
  let plan = null;
  let returningHome = false;
  const target = { x: targetX, y: targetY };
  if (!preferredRaft && previousTrip && previousTrip.stage === 'working' && !settler.isPossessed) {
    if (targetIsOnDockLand(previousTrip.dock, target)) {
      plan = planRaftDockReturn(settler, previousTrip.raft, previousTrip.dock, targetX, targetY);
      returningHome = !!plan;
    }
    if (!plan && targetIsOnTripOriginLand(previousTrip, target)) {
      plan = planRaftTrip(settler, targetX, targetY, previousTrip.raft);
      returningHome = !!plan;
    }
  }
  if (!plan) plan = planRaftTrip(settler, targetX, targetY, preferredRaft);
  if (!plan) return false;
  if (!returningHome && !preferredRaft && !settler.isPossessed &&
      game.buildings.includes(plan.raft.dock) && plan.raft.dock.type === 'dock') {
    if (targetIsOnDockLand(plan.raft.dock, { x: targetX, y: targetY })) {
      const dockPlan = planRaftDockReturn(settler, plan.raft, plan.raft.dock, targetX, targetY);
      if (dockPlan) {
        plan = dockPlan;
        returningHome = true;
      }
    }
  }
  const { raft, source, shore, route } = plan;
  const previousRaft = previousTrip && previousTrip.raft;
  const alreadyAboard = !!(settler.onRaft && previousTrip && previousTrip.raft === raft);
  if (previousRaft && previousRaft !== raft) {
    if (previousRaft.passenger === settler) previousRaft.passenger = null;
    if (previousRaft.currentPassengerId === settler.id) delete previousRaft.currentPassengerId;
  }
  raft.passenger = settler;
  raft.currentPassengerId = settler.id;
  settler.raftTrip = {
    raft,
    dock: source.dock,
    originWater: { x: source.water.x, y: source.water.y },
    originLand: { x: source.land.x, y: source.land.y },
    shore: { x: shore.land.x, y: shore.land.y },
    waterPath: route.map(tile => ({ x: tile.x, y: tile.y })),
    waterIndex: 0,
    stage: alreadyAboard ? 'outbound' : 'approach',
    target: { x: targetX, y: targetY },
    returningHome
  };
  if (!alreadyAboard) attachRaftCompanions(settler, source.land);
  return true;
}

function setPassengerPosition(settler, raft, dx, dy) {
  const oldX = settler.x, oldY = settler.y;
  settler.x = raft.x + dx;
  settler.y = raft.y + dy;
  settler.onRaft = true;
  settler.aimVx = settler.x - oldX;
  settler.aimVy = settler.y - oldY;
  syncRaftCompanions(settler);
}

function startShoreTransition(trip, stage, from, to) {
  trip.stage = stage;
  trip.transition = {
    from: { x: from.x, y: from.y },
    to: { x: to.x, y: to.y },
    elapsed: 0
  };
}

function tickShoreTransition(settler, trip, dt) {
  const transition = trip.transition;
  if (!transition) return true;
  const oldX = settler.x, oldY = settler.y;
  transition.elapsed = Math.min(RAFT_SHORE_TRANSITION_SECONDS, transition.elapsed + Math.max(0, dt));
  const progress = transition.elapsed / RAFT_SHORE_TRANSITION_SECONDS;
  const eased = progress * progress * (3 - 2 * progress);
  settler.x = transition.from.x + (transition.to.x - transition.from.x) * eased;
  settler.y = transition.from.y + (transition.to.y - transition.from.y) * eased;
  if (dt > 0) {
    settler.aimVx = (settler.x - oldX) / (dt * 60);
    settler.aimVy = (settler.y - oldY) / (dt * 60);
  }
  syncRaftCompanions(settler);
  return progress >= 1;
}

function sail(settler, dt) {
  const trip = settler.raftTrip, raft = trip.raft;
  const path = trip.waterPath || [];
  let index = trip.waterIndex || 0;
  const step = Math.max(0, settler.speed * GAME_CONFIG.movementScale * dt * 60);
  if (!path.length || index >= path.length) return true;
  let remaining = step;
  while (remaining > 0 && index < path.length) {
    const target = path[index];
    const dx = target.x - raft.x, dy = target.y - raft.y;
    const distance = Math.hypot(dx, dy);
    if (distance > 0) {
      raft.angle = Math.atan2(dy, dx);
      settler.facing = raft.angle;
    }
    if (distance <= remaining) {
      raft.x = target.x;
      raft.y = target.y;
      remaining -= distance;
      index++;
    } else {
      raft.x += (target.x - raft.x) / distance * remaining;
      raft.y += (target.y - raft.y) / distance * remaining;
      remaining = 0;
    }
  }
  trip.waterIndex = index;
  setPassengerPosition(settler, raft, 0, 0);
  return index >= path.length;
}

function landingCanReachTarget(land, targetReaches) {
  if (!targetReaches) return true;
  const { gx, gy } = getGridPos(land.x, land.y);
  return targetReaches.some(reach => getReachSteps(reach, gx, gy) >= 0);
}

function nearestFreeLanding(water, settler, targetReaches) {
  const candidates = [];
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const gx = Math.floor(water.x / TILE_SIZE) + dx, gy = Math.floor(water.y / TILE_SIZE) + dy;
    const land = tileAt(gx, gy);
    if (isFreeLanding(land, settler) && landingCanReachTarget(land, targetReaches)) candidates.push(land);
  }
  return candidates.sort((a, b) => Math.hypot(a.x - settler.x, a.y - settler.y) - Math.hypot(b.x - settler.x, b.y - settler.y))[0] || null;
}

function isFreeLanding(land, settler) {
  const { gx, gy } = getGridPos(land.x, land.y);
  if (isTileBlockedForSettler(gx, gy)) return false;
  return !game.settlers.some(other => other !== settler &&
    other.raftCompanionId !== settler.id &&
    Math.hypot(other.x - land.x, other.y - land.y) < (other.radius || 10) + 10);
}

function landingAtWater(water, settler, preferred, target) {
  const targetReaches = target ? getTargetReaches(target.x, target.y) : null;
  return preferred && isFreeLanding(preferred, settler) && landingCanReachTarget(preferred, targetReaches)
    ? preferred
    : nearestFreeLanding(water, settler, targetReaches);
}

function finishTrip(settler, water, land) {
  const trip = settler.raftTrip, raft = trip.raft;
  raft.x = water.x;
  raft.y = water.y;
  raft.passenger = null;
  settler.x = land.x;
  settler.y = land.y;
  settler.path = null;
  settler.onRaft = false;
  settler.raftTrip = null;
  releaseRaftCompanions(settler);
  if (trip.returningHome || targetIsOnDockLand(trip.dock, trip.target)) delete raft.currentPassengerId;
}

function finishOutboundTrip(settler, trip) {
  const raft = trip.raft;
  raft.passenger = null;
  if (trip.returningHome || settler.isPossessed) {
    settler.raftTrip = null;
  } else if (!game.buildings.includes(trip.dock) || trip.dock.type !== 'dock') {
    trip.stage = 'working';
    trip.behaviour = null;
  } else if (targetIsOnDockLand(trip.dock, trip.target)) {
    const completedTrip = settler.raftTrip;
    returnRaftToDock(settler);
    if (settler.raftTrip !== completedTrip && settler.raftTrip && settler.raftTrip.returningHome) {
      for (const pet of raftCompanions(settler)) pet.onRaft = false;
      return true;
    }
    trip.stage = 'working';
    trip.behaviour = null;
  } else {
    trip.stage = 'working';
    trip.behaviour = null;
  }
  if (settler.raftTrip === trip || !settler.raftTrip) releaseRaftCompanions(settler);
  return false;
}

export function createDockRaft(dock) {
  if (!dock || !game.buildings.includes(dock) || dock.type !== 'dock') return false;
  const config = GAME_CONFIG.buildings.dock.raft;
  const water = dock.pierWater && game.waterTiles.find(tile => tile.x === dock.pierWater.x && tile.y === dock.pierWater.y);
  if (!water || game.rafts.filter(raft => raft.dock === dock).length >= config.max) return false;
  const count = game.rafts.filter(raft => raft.dock === dock).length;
  game.rafts.push({
    x: water.x + (count - 1) * 5,
    y: water.y + (count % 2 ? 3 : -3),
    dock,
    homeX: water.x,
    homeY: water.y,
    passenger: null
  });
  return true;
}

function nearestRaftWreckLocation(raft) {
  indexWater();
  const origin = getGridPos(raft.x, raft.y);
  const maxRadius = Math.max(game.COLS, game.ROWS);
  for (let radius = 0; radius <= maxRadius; radius++) {
    const candidates = [];
    for (let gy = origin.gy - radius; gy <= origin.gy + radius; gy++) {
      for (let gx = origin.gx - radius; gx <= origin.gx + radius; gx++) {
        if (Math.max(Math.abs(gx - origin.gx), Math.abs(gy - origin.gy)) !== radius ||
            isTileBlockedForSettler(gx, gy) || waterByKey.has(`${gx},${gy}`)) continue;
        if (game.raftWrecks.some(wreck => {
          const position = getGridPos(wreck.x, wreck.y);
          return position.gx === gx && position.gy === gy;
        })) continue;
        const point = tileAt(gx, gy);
        if (game.settlers.some(settler => settler !== raft.passenger && settler.hp > 0 &&
            Math.hypot(settler.x - point.x, settler.y - point.y) < (settler.radius || 10) + 10)) continue;
        candidates.push(point);
      }
    }
    if (candidates.length) {
      return candidates.sort((a, b) =>
        Math.hypot(a.x - raft.x, a.y - raft.y) - Math.hypot(b.x - raft.x, b.y - raft.y)
      )[0];
    }
  }
  return null;
}

export function destroyLostRaft(raft) {
  const index = game.rafts.indexOf(raft);
  if (index < 0) return false;
  const location = nearestRaftWreckLocation(raft);
  const passenger = raft.passenger;
  const cost = GAME_CONFIG.buildings.dock.raft.cost;
  const yieldItems = Object.fromEntries(Object.entries(cost)
    .map(/** @returns {[string, number]} */ ([item, amount]) => [item, Math.floor(amount / 2)])
    .filter(([, amount]) => amount > 0));
  game.rafts.splice(index, 1);
  game.craftOrders = game.craftOrders.filter(order => order.raft !== raft);
  if (passenger && passenger.raftTrip?.raft === raft) {
    passenger.raftTrip = null;
    passenger.onRaft = false;
    releaseRaftCompanions(passenger);
  }
  raft.passenger = null;
  if (location) {
    const def = GAME_CONFIG.mapResources.raft_wreck;
    game.raftWrecks.push({
      ...location,
      hp: def.hp,
      maxHp: def.hp,
      priority: 0,
      yield: yieldItems
    });
  }
  return true;
}

export function isRaftNeededForSettlerReturn(raft) {
  return game.settlers.some(settler => settler.hp > 0 && settler.raftTrip &&
    settler.raftTrip.stage === 'working' && settler.raftTrip.raft === raft);
}

export function destroyOrphanedRafts() {
  for (const raft of [...game.rafts]) {
    const passengerId = raft.passenger?.id ?? raft.currentPassengerId;
    if (passengerId === undefined || game.settlers.some(settler => settler.id === passengerId && settler.hp > 0)) continue;
    destroyLostRaft(raft);
  }
}

export function returnRaftToDock(settler) {
  const trip = settler.raftTrip;
  if (!trip || trip.stage === 'returning') return;
  const dock = trip.dock;
  if (!game.buildings.includes(dock) || dock.type !== 'dock') {
    if (trip.stage === 'working') startRaftTrip(settler, trip.originLand.x, trip.originLand.y);
    return;
  }
  if (trip.raft.passenger && trip.raft.passenger !== settler) return;
  const plan = planRaftDockReturn(settler, trip.raft, dock, dock.x, dock.y);
  if (!plan) return;
  const previousRaft = trip.raft;
  const { raft, source, shore, route } = plan;
  const alreadyAboard = !!(settler.onRaft && trip.stage === 'working');
  if (previousRaft !== raft && previousRaft.passenger === settler) previousRaft.passenger = null;
  raft.passenger = settler;
  raft.currentPassengerId = settler.id;
  settler.raftTrip = {
    raft,
    dock,
    originWater: { x: source.water.x, y: source.water.y },
    originLand: { x: source.land.x, y: source.land.y },
    shore: { x: shore.land.x, y: shore.land.y },
    waterPath: route.map(tile => ({ x: tile.x, y: tile.y })),
    waterIndex: 0,
    stage: alreadyAboard ? 'outbound' : 'approach',
    target: { x: dock.x, y: dock.y },
    returningHome: true
  };
  if (!alreadyAboard) attachRaftCompanions(settler, source.land);
}

export function tickRaftTrip(settler, dt, walkOnLand) {
  const trip = settler.raftTrip;
  if (!trip) return false;
  const raft = trip.raft;
  if (!game.rafts.includes(raft) || !game.settlers.includes(settler)) {
    settler.raftTrip = null;
    settler.onRaft = false;
    releaseRaftCompanions(settler);
    if (raft.passenger === settler) raft.passenger = null;
    return false;
  }
  if (trip.stage === 'working') return false;
  if (trip.stage === 'approach') {
    const companionsReady = moveRaftCompanionsToOrigin(settler, trip, dt, walkOnLand);
    if (Math.hypot(trip.originLand.x - settler.x, trip.originLand.y - settler.y) > 8) {
      walkOnLand(settler, trip.originLand.x, trip.originLand.y, settler.speed, dt);
      return true;
    }
    if (!companionsReady) return true;
    startShoreTransition(trip, 'boarding', settler, raft);
    return true;
  }
  if (trip.stage === 'boarding') {
    if (tickShoreTransition(settler, trip, dt)) {
      trip.stage = 'outbound';
      settler.onRaft = true;
    }
    return true;
  }
  if (trip.stage === 'disembarking') {
    if (tickShoreTransition(settler, trip, dt)) return finishOutboundTrip(settler, trip);
    return true;
  }
  if (trip.stage === 'outbound' && sail(settler, dt)) {
    if (trip.waterTarget) {
      trip.stage = 'working';
      settler.onRaft = true;
      raft.passenger = settler;
      return true;
    }
    const landing = landingAtWater(raft, settler, trip.shore, trip.target);
    if (!landing) return true;
    trip.shore = landing;
    raft.homeX = raft.x;
    raft.homeY = raft.y;
    settler.onRaft = false;
    settler.path = null;
    startShoreTransition(trip, 'disembarking', settler, trip.shore);
    return true;
  }
  if (trip.stage === 'returning' && sail(settler, dt)) {
    const water = waterByKey.get(tileKey(trip.originWater.x, trip.originWater.y)) || nearestWater(trip.originWater);
    const preferred = trip.originLand;
    if (!water) {
      raft.passenger = null;
      settler.raftTrip = null;
      settler.onRaft = false;
      releaseRaftCompanions(settler);
      return false;
    }
    const land = landingAtWater(water, settler, preferred, trip.target);
    if (!land) return true;
    trip.landingWater = water;
    settler.onRaft = false;
    startShoreTransition(trip, 'returnDisembarking', settler, land);
    return true;
  }
  if (trip.stage === 'returnDisembarking') {
    if (tickShoreTransition(settler, trip, dt)) {
      const water = trip.landingWater;
      if (!game.buildings.includes(trip.dock) || trip.dock.type !== 'dock') {
        raft.dock = null;
        raft.homeX = water.x;
        raft.homeY = water.y;
      }
      finishTrip(settler, water, trip.transition.to);
      return false;
    }
    return true;
  }
  return trip.stage !== 'working';
}

function nearestWater(point) {
  indexWater();
  const empty = /** @type {import('../world/types.js').WaterTile | null} */ (null);
  return game.waterTiles.reduce((best, tile) =>
    (!best || Math.hypot(tile.x - point.x, tile.y - point.y) < Math.hypot(best.x - point.x, best.y - point.y) ? tile : best), empty);
}

export function moveEntityByRaft(entity, targetX, targetY, speed, isEnemy, dt, walkOnLand) {
  const raftMode = game.gameMode === 'endless' || (game.gameMode === 'menu' && game.menuScene === 'islands');
  if (isEnemy || !raftMode || entity.ghostly || entity.role === undefined || entity.role === 'pet' || isNecromancerZombie(entity)) return false;
  indexWater();
  const targetWater = waterByKey.get(tileKey(targetX, targetY));
  if (entity.onRaft && entity.raftTrip && (entity.isPossessed || entity.orderSpot || entity.order?.kind === 'walk')) {
    const trip = entity.raftTrip;
    const targetKey = targetWater ? tileKey(targetWater.x, targetWater.y) : null;
    const storedTargetKey = trip.target && tileKey(trip.target.x, trip.target.y);
    if (targetKey && trip.waterTarget && targetKey === storedTargetKey) {
      if (trip.stage !== 'working') tickRaftTrip(entity, dt, walkOnLand);
      return true;
    }
    if (!targetKey && !trip.waterTarget && storedTargetKey === tileKey(targetX, targetY) && trip.stage !== 'working') {
      tickRaftTrip(entity, dt, walkOnLand);
      return true;
    }
    const start = nearestWater(trip.raft);
    const routes = start && waterPathsFrom(start);
    if (!routes) return true;
    if (targetWater) {
      const route = waterPath(routes, targetWater);
      if (!route) return true;
      trip.target = { x: targetX, y: targetY };
      trip.waterTarget = true;
      trip.waterPath = route.map(tile => ({ x: tile.x, y: tile.y }));
      trip.waterIndex = 0;
      trip.stage = 'outbound';
      tickRaftTrip(entity, dt, walkOnLand);
      return true;
    }
    const targetReaches = getTargetReaches(targetX, targetY);
    let shore = null;
    const component = waterComponents.get(tileKey(start.x, start.y));
    for (const water of waterShoreTilesByComponent.get(component) || []) {
      const waterSteps = routes.distance.get(tileKey(water.x, water.y));
      if (waterSteps === undefined) continue;
      const land = getLandApproach(water, targetReaches);
      if (!land) continue;
      const score = waterSteps + land.steps;
      if (!shore || score < shore.score) shore = { water, land, score };
    }
    if (!shore) return true;
    const route = waterPath(routes, shore.water);
    if (!route) return true;
    trip.target = { x: targetX, y: targetY };
    trip.waterTarget = false;
    trip.shore = { x: shore.land.x, y: shore.land.y };
    trip.waterPath = route.map(tile => ({ x: tile.x, y: tile.y }));
    trip.waterIndex = 0;
    trip.stage = 'outbound';
    tickRaftTrip(entity, dt, walkOnLand);
    return true;
  }
  if (entity.raftTrip) {
    if (entity.raftTrip.stage !== 'working') {
      tickRaftTrip(entity, dt, walkOnLand);
      return true;
    }
    if (getReachDistanceToResource(getSettlerReach(entity), { x: targetX, y: targetY }) !== Infinity ||
        (!entity.onRaft && targetIsOnSettlerLand(entity, { x: targetX, y: targetY }))) return false;
    if (targetWater && startRaftTripToWater(entity, targetX, targetY)) {
      tickRaftTrip(entity, dt, walkOnLand);
      return true;
    }
    if (!startRaftTrip(entity, targetX, targetY)) return false;
    tickRaftTrip(entity, dt, walkOnLand);
    return true;
  }
  const reach = getSettlerReach(entity);
  if (getReachDistanceToResource(reach, { x: targetX, y: targetY }) !== Infinity) return false;
  if (targetWater && startRaftTripToWater(entity, targetX, targetY)) {
    tickRaftTrip(entity, dt, walkOnLand);
    return true;
  }
  if (!startRaftTrip(entity, targetX, targetY)) return false;
  tickRaftTrip(entity, dt, walkOnLand);
  return true;
}

export function moveEntityWithRaft(entity, raft, targetX, targetY, dt, walkOnLand) {
  if (entity.role === 'pet' || entity.ghostly || isNecromancerZombie(entity)) return false;
  if (!game.rafts.includes(raft) || (raft.passenger && raft.passenger !== entity)) return false;
  if (entity.raftTrip) {
    if (entity.raftTrip.stage === 'working') return false;
    tickRaftTrip(entity, dt, walkOnLand);
    return true;
  }
  if (!startRaftTrip(entity, targetX, targetY, raft)) return false;
  tickRaftTrip(entity, dt, walkOnLand);
  return true;
}
