// Settlers can use a dock's rafts to cross connected water, then return them after their work.

import { GAME_CONFIG } from '../../content/configs/index.js';
import { TILE_SIZE, game, getGridPos, getTileIndex, worldEpoch } from '../world/index.js';
import { getReachDistanceToResource, getReachSteps, getSettlerBlockedGrid, getSettlerReach, isTileBlockedForSettler } from './pathfinding.js';

let indexedWater = null;
let indexedWaterStamp = '';
let waterByKey = new Map();
let waterComponents = new Map();
let indexedLandStamp = '';
let landComponents = new Int32Array(0);
let landByWaterComponent = new Map();

const tileKey = (x, y) => {
  const { gx, gy } = getGridPos(x, y);
  return `${gx},${gy}`;
};
const tileAt = (gx, gy) => ({ x: gx * TILE_SIZE + TILE_SIZE / 2, y: gy * TILE_SIZE + TILE_SIZE / 2 });
const neighbours = (tile, map) => {
  const out = [];
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const water = map.get(tileKey(tile.x + dx * TILE_SIZE, tile.y + dy * TILE_SIZE));
    if (water) out.push(water);
  }
  return out;
};

function indexWater() {
  const first = game.waterTiles[0], last = game.waterTiles[game.waterTiles.length - 1];
  const stamp = `${game.waterTiles.length}|${first ? `${first.x},${first.y}` : ''}|${last ? `${last.x},${last.y}` : ''}`;
  if (indexedWater === game.waterTiles && indexedWaterStamp === stamp) return;
  indexedWater = game.waterTiles;
  indexedWaterStamp = stamp;
  waterByKey = new Map(game.waterTiles.map(tile => [tileKey(tile.x, tile.y), tile]));
  waterComponents = new Map();
  let component = 0;
  for (const start of game.waterTiles) {
    const key = tileKey(start.x, start.y);
    if (waterComponents.has(key)) continue;
    component++;
    const queue = [start];
    waterComponents.set(key, component);
    for (let i = 0; i < queue.length; i++) {
      for (const next of neighbours(queue[i], waterByKey)) {
        const nextKey = tileKey(next.x, next.y);
        if (waterComponents.has(nextKey)) continue;
        waterComponents.set(nextKey, component);
        queue.push(next);
      }
    }
  }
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
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const landComponent = getLandComponent(gx + dx, gy + dy);
      if (landComponent) shores.add(landComponent);
    }
  }
}

function getLandComponent(gx, gy) {
  if (gx < 0 || gx >= game.COLS || gy < 0 || gy >= game.ROWS) return 0;
  return landComponents[gy * game.COLS + gx];
}

function landComponentsNear(point, includeCenter = false) {
  const components = new Set();
  const { gx, gy } = getGridPos(point.x, point.y);
  if (includeCenter) {
    const component = getLandComponent(gx, gy);
    if (component) components.add(component);
  }
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const component = getLandComponent(gx + dx, gy + dy);
    if (component) components.add(component);
  }
  return components;
}

function getLandApproach(water, reach) {
  const candidates = [];
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const gx = Math.floor(water.x / TILE_SIZE) + dx, gy = Math.floor(water.y / TILE_SIZE) + dy;
    const steps = getReachSteps(reach, gx, gy);
    if (steps >= 0) candidates.push({ ...tileAt(gx, gy), steps });
  }
  return candidates.sort((a, b) => a.steps - b.steps)[0] || null;
}

function waterPathsFrom(from) {
  indexWater();
  const start = waterByKey.get(tileKey(from.x, from.y));
  if (!start) return null;
  const startKey = tileKey(start.x, start.y);
  const previous = /** @type {Map<string, string | null>} */ (new Map([[startKey, null]]));
  const distance = new Map([[startKey, 0]]);
  const queue = [start];
  for (let i = 0; i < queue.length; i++) {
    for (const next of neighbours(queue[i], waterByKey)) {
      const key = tileKey(next.x, next.y);
      if (previous.has(key)) continue;
      const parentKey = tileKey(queue[i].x, queue[i].y);
      previous.set(key, parentKey);
      distance.set(key, (distance.get(parentKey) || 0) + 1);
      queue.push(next);
    }
  }
  return { previous, distance };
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

function planRaftTrip(settler, targetX, targetY, preferredRaft = null) {
  indexWater();
  if (!game.rafts.length || !game.waterTiles.length) return null;
  const reach = getSettlerReach(settler, true);
  const targetReach = getSettlerReach({ x: targetX, y: targetY }, true);
  let best = null;
  for (const raft of game.rafts) {
    if (preferredRaft && raft !== preferredRaft) continue;
    if (raft.passenger && raft.passenger !== settler) continue;
    const source = sourceFor(raft, reach);
    if (!source) continue;
    const component = waterComponents.get(tileKey(source.water.x, source.water.y));
    if (!component) continue;
    const routes = waterPathsFrom(source.water);
    let shore = null;
    for (const water of game.waterTiles) {
      if (waterComponents.get(tileKey(water.x, water.y)) !== component) continue;
      const waterSteps = routes && routes.distance.get(tileKey(water.x, water.y));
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
  const source = sourceFor(raft, reach);
  if (!source) return null;
  const route = waterPath(waterPathsFrom(source.water), dockWater);
  if (!route) return null;
  const targetReach = getSettlerReach({ x: targetX, y: targetY }, true);
  const land = getLandApproach({ x: dock.x, y: dock.y }, targetReach);
  if (!land) return null;
  return { raft, source, shore: { water: dockWater, land }, route, score: route.length };
}

function targetIsOnDockLand(dock, target) {
  if (!dock || !game.buildings.includes(dock) || dock.type !== 'dock') return false;
  const reach = getSettlerReach({ x: dock.x, y: dock.y }, true);
  return getReachDistanceToResource(reach, target) !== Infinity;
}

export function canReachByRaft(settler, target) {
  const availableRafts = game.rafts.filter(raft => !raft.passenger || raft.passenger === settler);
  if (!availableRafts.length || !game.waterTiles.length) return false;
  indexWater();
  indexLandComponents();
  const sourceLand = landComponentsNear(settler, true);
  const targetLand = landComponentsNear(target, true);
  if (!sourceLand.size || !targetLand.size) return false;
  for (const raft of availableRafts) {
    const dock = game.buildings.includes(raft.dock) && raft.dock.type === 'dock' ? raft.dock : null;
    const water = waterByKey.get(tileKey(raft.x, raft.y)) ||
      (dock && dock.pierWater ? waterByKey.get(tileKey(dock.pierWater.x, dock.pierWater.y)) : null);
    if (!water) continue;
    const waterComponent = waterComponents.get(tileKey(water.x, water.y));
    const shores = waterComponent && landByWaterComponent.get(waterComponent);
    if (!shores) continue;
    const atDock = dock && dock.pierWater && tileKey(water.x, water.y) === tileKey(dock.pierWater.x, dock.pierWater.y);
    const boardLand = landComponentsNear(atDock ? dock : water);
    if ([...boardLand].some(component => sourceLand.has(component)) &&
        [...targetLand].some(component => shores.has(component))) return true;
  }
  return false;
}

function startRaftTrip(settler, targetX, targetY, preferredRaft = null) {
  const previousTrip = settler.raftTrip;
  let plan = null;
  let returningHome = false;
  if (!preferredRaft && previousTrip && previousTrip.stage === 'working' && !settler.isPossessed &&
      targetIsOnDockLand(previousTrip.dock, { x: targetX, y: targetY })) {
      plan = planRaftDockReturn(settler, previousTrip.raft, previousTrip.dock, targetX, targetY);
      returningHome = !!plan;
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
  if (previousRaft && previousRaft !== raft && previousRaft.passenger === settler) previousRaft.passenger = null;
  raft.passenger = settler;
  settler.raftTrip = {
    raft,
    dock: source.dock,
    originWater: { x: source.water.x, y: source.water.y },
    originLand: { x: source.land.x, y: source.land.y },
    shore: { x: shore.land.x, y: shore.land.y },
    waterPath: route.map(tile => ({ x: tile.x, y: tile.y })),
    waterIndex: 0,
    stage: 'approach',
    target: { x: targetX, y: targetY },
    returningHome
  };
  return true;
}

function setPassengerPosition(settler, raft, dx, dy) {
  const oldX = settler.x, oldY = settler.y;
  settler.x = raft.x + dx;
  settler.y = raft.y + dy;
  settler.onRaft = true;
  settler.aimVx = settler.x - oldX;
  settler.aimVy = settler.y - oldY;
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

function nearestFreeLanding(water, settler) {
  const candidates = [];
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const gx = Math.floor(water.x / TILE_SIZE) + dx, gy = Math.floor(water.y / TILE_SIZE) + dy;
    const land = tileAt(gx, gy);
    if (isTileBlockedForSettler(gx, gy)) continue;
    if (game.settlers.some(other => other !== settler && Math.hypot(other.x - land.x, other.y - land.y) < (other.radius || 10) + 10)) continue;
    candidates.push(land);
  }
  return candidates.sort((a, b) => Math.hypot(a.x - settler.x, a.y - settler.y) - Math.hypot(b.x - settler.x, b.y - settler.y))[0] || null;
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

export function isRaftNeededForSettlerReturn(raft) {
  return game.settlers.some(settler => settler.hp > 0 && settler.raftTrip &&
    settler.raftTrip.stage === 'working' && settler.raftTrip.raft === raft);
}

export function returnRaftToDock(settler) {
  const trip = settler.raftTrip;
  if (!trip || trip.stage === 'returning') return;
  const dock = trip.dock;
  if (!game.buildings.includes(dock) || dock.type !== 'dock') {
    settler.raftTrip = null;
    return;
  }
  if (trip.raft.passenger && trip.raft.passenger !== settler) return;
  const plan = planRaftDockReturn(settler, trip.raft, dock, dock.x, dock.y);
  if (!plan) return;
  const previousRaft = trip.raft;
  const { raft, source, shore, route } = plan;
  if (previousRaft !== raft && previousRaft.passenger === settler) previousRaft.passenger = null;
  raft.passenger = settler;
  settler.raftTrip = {
    raft,
    dock,
    originWater: { x: source.water.x, y: source.water.y },
    originLand: { x: source.land.x, y: source.land.y },
    shore: { x: shore.land.x, y: shore.land.y },
    waterPath: route.map(tile => ({ x: tile.x, y: tile.y })),
    waterIndex: 0,
    stage: 'approach',
    target: { x: dock.x, y: dock.y },
    returningHome: true
  };
}

export function tickRaftTrip(settler, dt, walkOnLand) {
  const trip = settler.raftTrip;
  if (!trip) return false;
  const raft = trip.raft;
  if (!game.rafts.includes(raft) || !game.settlers.includes(settler)) {
    settler.raftTrip = null;
    settler.onRaft = false;
    if (raft.passenger === settler) raft.passenger = null;
    return false;
  }
  if (trip.stage === 'working') return false;
  if (trip.stage === 'approach') {
    if (Math.hypot(trip.originLand.x - settler.x, trip.originLand.y - settler.y) > 8) {
      walkOnLand(settler, trip.originLand.x, trip.originLand.y, settler.speed, dt);
      return true;
    }
    trip.stage = 'outbound';
  }
  if (trip.stage === 'outbound' && sail(settler, dt)) {
    settler.x = trip.shore.x;
    settler.y = trip.shore.y;
    settler.path = null;
    settler.onRaft = false;
    raft.homeX = raft.x;
    raft.homeY = raft.y;
    raft.passenger = null;
    if (trip.returningHome || settler.isPossessed || !game.buildings.includes(trip.dock)) {
      settler.raftTrip = null;
    } else if (targetIsOnDockLand(trip.dock, trip.target)) {
      const completedTrip = settler.raftTrip;
      returnRaftToDock(settler);
      if (settler.raftTrip !== completedTrip && settler.raftTrip && settler.raftTrip.returningHome) return true;
      trip.stage = 'working';
      trip.behaviour = null;
    } else {
      trip.stage = 'working';
      trip.behaviour = null;
    }
    return false;
  }
  if (trip.stage === 'returning' && sail(settler, dt)) {
    const water = waterByKey.get(tileKey(trip.originWater.x, trip.originWater.y)) || nearestWater(trip.originWater);
    const dock = game.buildings.includes(trip.dock) && trip.dock.type === 'dock' ? trip.dock : null;
    const preferred = trip.originLand;
    const land = preferred && !isTileBlockedForSettler(Math.floor(preferred.x / TILE_SIZE), Math.floor(preferred.y / TILE_SIZE))
      ? preferred
      : water && nearestFreeLanding(water, settler);
    if (water && land) {
      if (!dock) { raft.dock = null; raft.homeX = water.x; raft.homeY = water.y; }
      finishTrip(settler, water, land);
    } else {
      raft.passenger = null;
      settler.raftTrip = null;
    }
    return false;
  }
  return trip.stage !== 'working';
}

function nearestWater(point) {
  indexWater();
  return game.waterTiles.reduce((best, tile) =>
    (!best || Math.hypot(tile.x - point.x, tile.y - point.y) < Math.hypot(best.x - point.x, best.y - point.y) ? tile : best), null);
}

export function moveEntityByRaft(entity, targetX, targetY, speed, isEnemy, dt, walkOnLand) {
  if (isEnemy || game.gameMode !== 'endless' || entity.ghostly || entity.role === undefined) return false;
  if (entity.raftTrip) {
    if (entity.raftTrip.stage !== 'working') {
      tickRaftTrip(entity, dt, walkOnLand);
      return true;
    }
    if (getReachDistanceToResource(getSettlerReach(entity), { x: targetX, y: targetY }) !== Infinity) return false;
    if (!startRaftTrip(entity, targetX, targetY)) return false;
    tickRaftTrip(entity, dt, walkOnLand);
    return true;
  }
  const reach = getSettlerReach(entity);
  if (getReachDistanceToResource(reach, { x: targetX, y: targetY }) !== Infinity) return false;
  if (!startRaftTrip(entity, targetX, targetY)) return false;
  tickRaftTrip(entity, dt, walkOnLand);
  return true;
}

export function moveEntityWithRaft(entity, raft, targetX, targetY, dt, walkOnLand) {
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
