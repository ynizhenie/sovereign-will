// Farmers plant and water the zones, gather grass; workers with free hands pick tree fruit

// ---- Apple trees

import { GAME_CONFIG, getDefinition } from '../../../content/configs/index.js';
import { game, getGridPos, onceThisTick, resetTileIndex } from '../../../engine/world/index.js';
import { hasToolFamily } from '../../colony/equipment/index.js';
import { canAfford, hasRoomToCarry, payCost } from '../../colony/storage/index.js';
import { isTileOccupied } from '../building/index.js';
import { isNight, isWaterReachable } from '../../world/index.js';
import { addUnitExperience, getUnitWorkSpeedMultiplier } from '../../colony/settlers/index.js';
import { getMapResourceDef, harvest, isFreeHands, pickFruitFrom, fruitTreesAmong, getTreeFruitConfig, isTreeFruitReady } from '../gathering/index.js';
import { canBeFarmZone, makeAppleTree, makePalmTree } from './farming.rules.js';
import { ejectEntitiesFromTile, getReachDistanceToResource, getReachSteps, getSettlerReach, moveEntityTowards } from '../../../engine/movement/index.js';
import { faceTowards } from '../../colony/settlers/index.js';
import { playSound } from '../../../app/index.js';

// The player's marks for fruit: one worker picks each marked ripe tree; unmarked fruit is gathered
// like any other resource, the nearest one first (see pickResourceToHarvest).
const fruitCandidatesOnce = onceThisTick();
export function pickTreeFruit(s, tick) {
  if (s.role !== 'worker' || s.isPossessed || tick.isWaveActive) return false;
  // one with a tool or weapon picks only a tree the player marked for its fruit, and only while no
  // worker with free hands is free for it (#232: they were left on the tree)
  const handsOnly = s.tool !== 'none' || s.weapon !== 'fist';
  // (#306) whether anyone has free hands: the same for all who don't, once a tick
  const freeHandsOnce = onceThisTick();
  if (handsOnly && freeHandsOnce(() => game.settlers.some(isFreeHands))) return false;
  if (s.carrying && !hasRoomToCarry(s)) return false;
  // (#322) the marked trees, worked out once for all the workers
  const candidates = fruitCandidatesOnce(() => fruitTreesAmong().filter(t =>
    isTreeFruitReady(t) && t.priority > 0 && !t.nightOrderBlocked && !t.unreachableOrderBlocked &&
    t.markIntent === (t.apple ? 'apples' : 'coconuts') && getTreeFruitConfig(t)));
  if (!candidates.length) return false; // (no walking distances to work out then either)
  const nightOrderTarget = s.drowsy && isNight() ? s.nightOrderTarget : null;
  const skipped = t => s.skippedResource === t && game.pathTick < s.skippedUntilTick;
  const reach = getSettlerReach(s);
  let target = null, best = Infinity;
  for (const t of candidates) {
    if (nightOrderTarget && nightOrderTarget !== t) continue;
    if (tick.fruitAssignments.has(t) || skipped(t)) continue;
    const d = getReachDistanceToResource(reach, t) - 1000;
    if (d < best) { best = d; target = t; }
  }
  if (!target || best === Infinity) return false;
  tick.fruitAssignments.add(target);
  if (!pickFruitFrom(s, target, tick.dt)) {
    s.skippedResource = target;
    s.skippedUntilTick = game.pathTick + 5 * 60;
    return false;
  }
  return true;
}
export const pickApples = pickTreeFruit;

// ---- Watering

// A farmer with a watering can waters growing crops (wheat plots, saplings) that aren't watered yet,
// filling up at the nearest water it can reach; a watered crop grows faster (GAME_CONFIG.gear.wateringCan)
export function waterCrops(s, tick) {
  if (isNight() || s.role !== 'worker' || !hasToolFamily(s.tool, 'hoe') || !s.wateringCan || s.carrying || s.isPossessed || tick.isWaveActive) return false;
  const can = GAME_CONFIG.gear.wateringCan;
  const thirsty = [...game.farmPlots.filter(f => f.growth < 100), ...game.trees.filter(t => t.isGrowing)]
    .filter(c => !c.watered && !tick.wateringAssignments.has(c));
  if (thirsty.length === 0) return false;
  s.patrolTarget = null;
  s.usingCan = 0.3; // the can in hand, the hoe on its back (see render)
  if (!(s.waterCharges > 0)) {
    const water = game.waterTiles.filter(w => isWaterReachable(w))
      .sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y))[0];
    if (!water) return false;
    if (Math.hypot(water.x - s.x, water.y - s.y) > 32) moveEntityTowards(s, water.x, water.y, s.speed, false, tick.dt);
    else { s.waterCharges = can.charges; playSound('splash', s); }
    return true;
  }
  const crop = thirsty.sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y))[0];
  tick.wateringAssignments.add(crop);
  if (Math.hypot(crop.x - s.x, crop.y - s.y) > 24) {
    moveEntityTowards(s, crop.x, crop.y, s.speed, false, tick.dt);
  } else {
    crop.watered = true;
    playSound('drip', crop);
    s.waterCharges--;
    s.working = 0.1;
  }
  return true;
}

// ---- Fertiliser

// A farmer with a backpack, between waves, carries dung from a compost heap (#232) to a crop not fertilised yet;
// the plot's next harvest yields more (GAME_CONFIG.fertilizer). Called off its way (a wave), it drops the
// dung where it is (#201)
export function fertilize(s, tick) {
  if (s.carrying && s.carrying.toHeap) return false; // on its way to the heap (cleanDung, #199)
  const carriesDung = !!s.carrying && s.carrying.type === 'dung';
  if (isNight()) {
    if (carriesDung) { game.dung.push({ x: s.x, y: s.y, age: 0, by: s, byLeft: false }); s.carrying = null; }
    return false;
  }
  const able = s.role === 'worker' && hasToolFamily(s.tool, 'hoe') && s.backpack && !s.isPossessed && !tick.isWaveActive;
  if (carriesDung && !able) {
    game.dung.push({ x: s.x, y: s.y, age: 0, by: s, byLeft: false });
    s.carrying = null;
    return false;
  }
  if (!able || (s.carrying && !carriesDung)) return false;
  const near = list => list.sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y))[0];
  const plot = near(game.farmPlots.filter(f => !f.fertilized && !tick.fertilizeAssignments.has(f)));
  if (!plot) {
    if (carriesDung) { game.dung.push({ x: s.x, y: s.y, age: 0, by: s, byLeft: false }); s.carrying = null; }
    return false;
  }
  if (!carriesDung) {
    // from a compost heap (#232): no more farmers going to one than it has dung
    const heap = near(game.buildings.filter(b => b.side !== 'red' && b.type === 'dung_heap' && (b.dung || 0) > (tick.heapTakers.get(b) || 0)));
    if (!heap) return false;
    tick.heapTakers.set(heap, (tick.heapTakers.get(heap) || 0) + 1);
    tick.fertilizeAssignments.add(plot);
    s.patrolTarget = null;
    if (Math.hypot(heap.x - s.x, heap.y - s.y) > 32) moveEntityTowards(s, heap.x, heap.y, s.speed, false, tick.dt);
    else { heap.dung--; s.carrying = { type: 'dung', amount: 1 }; }
    return true;
  }
  tick.fertilizeAssignments.add(plot);
  s.patrolTarget = null;
  if (Math.hypot(plot.x - s.x, plot.y - s.y) > 20) {
    moveEntityTowards(s, plot.x, plot.y, s.speed, false, tick.dt);
  } else {
    plot.fertilized = true;
    s.carrying = null;
    s.working = 0.1;
  }
  return true;
}

// A farmer with nothing to plant or harvest gathers grass (see canSettlerHarvest)
export function farmerGathersGrass(s, tick) {
  if (isNight() || !hasToolFamily(s.tool, 'hoe')) return false;
  tick.idleFarmer = s;
  const busy = harvest(s, tick);
  tick.idleFarmer = null;
  return busy;
}

// ---- Farm zones

// What's gathered by hand (grass, sticks, pebbles, bushes) lying on a farm zone tile: workers without a
// tool take it home first (worked as if marked with priority 1), so the tile can be planted
export function findZoneBlockers(allResources, resourceKind) {
  const blockers = new Set();
  if (game.farmZones.length === 0) return blockers;
  const zoneTiles = new Set(game.farmZones.map(z => `${z.x},${z.y}`));
  for (const r of allResources) {
    const kind = resourceKind.get(r);
    const def = getMapResourceDef(kind);
    if (def && !def.tool && kind !== 'farm' && kind !== 'boar' && zoneTiles.has(`${r.x},${r.y}`)) blockers.add(r);
  }
  return blockers;
}

// Farmers (a worker with a hoe) plant the empty tiles of the player's farm zones, nearest first; one
// farmer per tile. Planting takes GAME_CONFIG.farming.plantSeconds and costs the crop's building cost.
export function tendFarmZones(s, tick) {
  if (isNight() || s.role !== 'worker' || !hasToolFamily(s.tool, 'hoe') || s.carrying || s.isPossessed || tick.isWaveActive) return false;
  const farming = GAME_CONFIG.farming;
  const reach = getSettlerReach(s);
  let target = null, best = Infinity;
  for (const zone of game.farmZones) {
    if (zone.crop === 'palm' && !canBeFarmZone(zone.x, zone.y, 'palm')) continue;
    if (tick.plantAssignments.has(zone) || isTileOccupied(zone.x, zone.y)) continue;
    const crop = getDefinition('buildings', farming.crops[zone.crop]);
    if (!crop || !canAfford(crop.cost || {})) continue;
    const g = getGridPos(zone.x, zone.y);
    const steps = getReachSteps(reach, g.gx, g.gy);
    if (steps !== -1 && steps < best) { best = steps; target = zone; }
  }
  if (!target) { s.plantProgress = 0; return false; }
  tick.plantAssignments.add(target);
  if (Math.hypot(target.x - s.x, target.y - s.y) > 12) {
    moveEntityTowards(s, target.x, target.y, s.speed, false, tick.dt);
    s.plantProgress = 0;
  } else {
    s.plantProgress = (s.plantProgress || 0) + tick.dt * getUnitWorkSpeedMultiplier(s, 'farming');
    s.working = 0.1;
    faceTowards(s, target.x, target.y);
    if (s.plantProgress >= farming.plantSeconds) {
      s.plantProgress = 0;
      playSound('dig', target);
      const cropId = farming.crops[target.crop];
      payCost(getDefinition('buildings', cropId).cost || {});
      if (cropId === 'wheat' || cropId === 'rice') {
        game.farmPlots.push({
          x: target.x, y: target.y, growth: 0, priority: 0, harvestProgress: 0,
          crop: target.crop, yield: { ...farming.harvest[target.crop] }
        });
      }
      else {
        const tree = { x: target.x, y: target.y, hp: 1, maxHp: 3, isGrowing: true, growProgress: 0, priority: 0 };
        game.trees.push(cropId === 'apple_sapling' ? makeAppleTree(tree) : cropId === 'palm_sapling' ? makePalmTree(tree) : tree);
      }
      addUnitExperience(s, 1, 'farming');
      ejectEntitiesFromTile(target.x, target.y);
      resetTileIndex();
    }
  }
  s.patrolTarget = null;
  return true;
}
