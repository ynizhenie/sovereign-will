// The colony at night (#257). Settlers go to sleep at their shelters (a tent, a grave, a den; the town hall
// with none), hunger stopped till they wake, then hungry. Soldiers keep watch by halves (the first half of the
// night one half, then the other): walking the base's edge, or by a campfire if there's one; the rest sleep.
// A wave due at night: wakeSeconds before it, everyone's woken. Awake out of the light, a settler fetches a
// crafted torch for the night, its tool or weapon on its back; with no torch for one, it keeps to the base.
// Torch posts are lit at dusk by a worker (postFirewood); a woodcutter gets firewood for the campfires.

import { GAME_CONFIG, getDefinition } from '../../../content/configs/index.js';
import { TILE_SIZE, game, getGridPos, townHall } from '../../../engine/world/index.js';
import { getRaftApproachPoint, getRaftWorkTarget, getReachDistanceToResource, getReachSteps, getSettlerReach, isRaftNeededForSettlerReturn, isTileBlockedForSettler, moveEntityTowards, returnRaftToDock, someEnemyNear } from '../../../engine/movement/index.js';
import { fetchFromStorage, findNearestStorage, getFreeStock, isAtStorage, moveSettlerToTownHall, stock, storeInto, takeStock, walkToStorage } from '../storage/index.js';
import { baseRadiusToward, isDefenseAlert } from '../../conflict/combat/index.js';
import { getPlayerFaction } from '../../factions/index.js';
import { getFishingSpots, getLights, getDayPhase, inEnemyTerritory, isNight, nightProgress } from '../../world/index.js';
import { faceTowards } from './settlers.draw.js';
import { says, someoneSays } from './settlers.voices.js';
import { freeCampfireSeat } from './settlers.idle.js';
import { playSound, playWorkSound } from '../../../app/index.js';

const config = () => GAME_CONFIG.daytime;
const hasCampfireFuel = () => Object.keys(GAME_CONFIG.cooking.fuel).some(fuel => (stock[fuel] || 0) > 0);
const isFighter = s => (s.role === 'soldier' || s.role === 'archer') && !s.towerAssignment;
const isFisher = s => s.role === 'worker' && s.tool === 'rod';
// Even-id fishers take the first half; odd-id fishers take the second.
const fisherNightShift = s => (Math.floor(s.id) % 2 === 0) === (nightProgress() < 0.5);
// a faction with hand torches needs them at night (the undead see in the dark; their torch posts still burn firewood, #326)
export const needsTorches = () => !!GAME_CONFIG.resources.torches.factions && GAME_CONFIG.resources.torches.factions.includes(getPlayerFaction().id);

// A soldier to cover a settler who has no torch: they go with them into the dark instead
// Only workers need an escort; fighters follow the same torch limit as everyone else
/** @param {ReadonlySet<object> | null} [excluded] */
export function findEscort(s, allowOnWatch = false, excluded = null) {
  if (!s || s.role !== 'worker') return null;
  const assigned = s.escortId != null && game.settlers.find(o => o.id === s.escortId);
  if (assigned && hasActiveEscort(s)) return assigned;
  const candidates = game.settlers.filter(o =>
    o !== s && (o.role === 'soldier' || o.role === 'archer') &&
    !o.isPossessed && !o.towerAssignment && !o.carrying && !o.escortingId && !excluded?.has(o.id)
  );
  const range = ((GAME_CONFIG.idle && GAME_CONFIG.idle.guardRange) || 120) * 2;
  const nearby = candidates.filter(o => Math.hypot(o.x - s.x, o.y - s.y) < range);
  // A marked night order can recall a watchman from the far side of the perimeter.
  return nearby.find(o => !onWatch(o)) ||
    (allowOnWatch && (nearby.find(onWatch) ||
      candidates.filter(onWatch).sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y))[0])) ||
    null;
}

function releaseEscort(s) {
  s.escortFollowing = false;
  if (s.escortId != null) {
    const escort = game.settlers.find(o => o.id === s.escortId);
    if (escort && escort.escortingId === s.id) escort.escortingId = null;
    s.escortId = null;
  }
  if (s.escortingId != null) {
    const settler = game.settlers.find(o => o.id === s.escortingId);
    if (settler && settler.escortId === s.id) settler.escortId = null;
    s.escortingId = null;
  }
}

function hasActiveEscort(s) {
  const escort = s.escortId != null && game.settlers.find(o => o.id === s.escortId);
  return !!escort && escort.escortingId === s.id && escort.hp > 0 &&
    !escort.isPossessed && !escort.towerAssignment && !escort.carrying;
}

function selectedNightOrderTarget(s) {
  if (s.orderTarget) return s.orderTarget;
  if (['harvest', 'apples', 'coconuts'].includes(s.order?.kind)) return s.order.target;
  if (s.orderSpot && (s.holdOrder || game.selectedSettler === s || game.selectedGroup.includes(s))) return s.orderSpot;
  return null;
}

function hasSelectedNightOrder(s) {
  return !!selectedNightOrderTarget(s);
}

function nightCraftOrderFor(s, tick) {
  if (!isNight() || s.role !== 'worker' || s.isPossessed || s.towerAssignment || s.temporary !== undefined ||
      s.masterId !== undefined || s.carrying || hasSelectedNightOrder(s)) return false;
  const crew = nightCrew(tick);
  const eligible = game.settlers.filter(o => o.role === 'worker' && !o.isPossessed && !o.towerAssignment &&
    o.temporary === undefined && o.masterId === undefined && !o.carrying && !o.targetEquipment &&
    !game.craftOrders.some(order => order.crafter === o) && !hasSelectedNightOrder(o) && !crew.has(o));
  const canCraft = o => !o.isPossessed && !o.towerAssignment && o.role !== 'pet' &&
    (o.role === 'worker' || !tick.isWaveActive);
  for (const order of game.craftOrders) {
    if ((order.crafter && game.settlers.includes(order.crafter) && canCraft(order.crafter)) ||
        (order.for && game.settlers.includes(order.for) && canCraft(order.for))) continue;
    const raftOrder = order.category === 'rafts';
    let item, place;
    if (raftOrder) {
      item = GAME_CONFIG.buildings.dock.raft;
      if (order.id === 'raft') {
        if (!order.dock || !game.buildings.includes(order.dock) || order.dock.type !== 'dock') continue;
        place = order.dock;
      } else if (order.id === 'dismantle') {
        const raft = order.raft;
        if (!raft || !game.rafts.includes(raft) || raft.passenger || isRaftNeededForSettlerReturn(raft)) continue;
        place = getRaftWorkTarget(raft);
      } else continue;
    } else {
      item = GAME_CONFIG[order.category]?.[order.id];
      if (!item) continue;
      place = item.madeBy === 'hand' ? townHall : game.buildings.find(b =>
        b.side !== 'red' && GAME_CONFIG.buildings[b.type]?.crafts === (item.cost?.iron ? 'smithy' : 'workshop'));
      if (!place) continue;
    }
    if (!item || (item.tool && (getDefinition('tools', s.tool)?.family || s.tool) !== item.tool)) continue;
    const ready = order.stage === 'waitRope'
      ? (stock.rope || 0) >= order.ropeNeeded
      : order.stage !== 'waitResources' ||
        Object.entries(order.waitFor || {}).every(([resource, amount]) => (stock[resource] || 0) >= amount);
    if (!ready) continue;
    const worker = eligible.filter(o => (!item.tool ||
      (getDefinition('tools', o.tool)?.family || o.tool) === item.tool) &&
      (!raftOrder || !!getRaftApproachPoint(o, place)))
      .sort((a, b) => (a.asleep ? 1 : 0) - (b.asleep ? 1 : 0) ||
        Math.hypot(a.x - place.x, a.y - place.y) - Math.hypot(b.x - place.x, b.y - place.y))[0];
    if (worker !== s) continue;
    order.crafter = s;
    return true;
  }
  return false;
}

function needsEscortForNightOrder(s, tick) {
  if (s.role !== 'worker') return false;
  const outsideReach = target => {
    const reach = nightReach(s, target);
    return reach !== Infinity && Math.hypot(target.x - townHall.x, target.y - townHall.y) > reach;
  };
  const manualTarget = selectedNightOrderTarget(s);
  const markedOrderNeedsEscort = !!s.drowsy && (
    tick.markedResources.some(r =>
      r.priority > 0 && !r.nightOrderBlocked && !r.unreachableOrderBlocked && outsideReach(r)
    ) || game.blueprints.some(outsideReach)
  );
  return (!!manualTarget && outsideReach(manualTarget)) || markedOrderNeedsEscort;
}

export function prepareSelectedNightOrder(s, tick) {
  if (!isNight() || !hasSelectedNightOrder(s)) return false;
  if (sleepAtNight(s, tick)) return true;
  return fetchNightTorch(s, tick);
}

function hasTwoFreeRafts() {
  let free = 0;
  for (const raft of game.rafts) {
    if (raft.passenger || game.craftOrders.some(order => order.category === 'rafts' && order.id === 'dismantle' && order.raft === raft)) continue;
    if (++free === 2) return true;
  }
  return false;
}

function fishingAtZone(s) {
  if (!isNight() || waveDue() || !isFisher(s) || !fisherNightShift(s) || s.carrying ||
      (!s.bait && !GAME_CONFIG.fishing.bait.some(cost => Object.entries(cost).every(([id, amount]) => getFreeStock(id) >= amount)))) return false;
  const spots = getFishingSpots().filter(w => {
    if ((w.fishCount ?? GAME_CONFIG.fishing.fishCapacity) <= 0 || inEnemyTerritory(w.x, w.y) ||
        game.buildings.some(b => b.x === w.x && b.y === w.y)) return false;
    return true;
  });
  if (!spots.length) return false;
  if (!s.onRaft) return true;
  if (!s.raftTrip?.raft) return false;
  if (s.raftTrip.stage !== 'working') return true;
  const raft = getGridPos(s.raftTrip.raft.x, s.raftTrip.raft.y);
  return spots.some(w => {
    const spot = getGridPos(w.x, w.y);
    return Math.abs(raft.gx - spot.gx) + Math.abs(raft.gy - spot.gy) <= 1;
  });
}

// Per-tick cache for night watch & fuel duty (avoids O(N^3 log N) repeated filter+sort inside sleepAtNight)
let nightRoleTick = -1, nightRoleCount = -1, nightRoleHalf = false;
/** @type {Set<object>} */
let watchCache = new Set();
/** @type {object | null} */
let fuelDutyCache = null;
let fuelDutyComputed = false;

function refreshWatchCache() {
  const half = nightProgress() < 0.5;
  if (nightRoleTick === game.pathTick && nightRoleCount === game.settlers.length && nightRoleHalf === half) return;
  nightRoleTick = game.pathTick;
  nightRoleCount = game.settlers.length;
  nightRoleHalf = half;
  watchCache = new Set();
  fuelDutyCache = null;
  fuelDutyComputed = false;
  const fighters = game.settlers.filter(isFighter).sort((a, b) => a.id - b.id);
  for (let k = 0; k < fighters.length; k++) {
    if ((k % 2 === 0) === half) watchCache.add(fighters[k]);
  }
}

// Its watch: the fighters by id, half on in the first half of the night, the other half in the second
export function onWatch(s) {
  if (!isNight() || !isFighter(s)) return false;
  refreshWatchCache();
  return watchCache.has(s);
}

// The one up getting firewood for the night (a woodcutter, while a soldier's on watch to guard it)
export function onFuelDuty(s) {
  if (!isNight() || (stock.firewood || 0) >= 1) return false;
  refreshWatchCache();
  if (!fuelDutyComputed) {
    fuelDutyComputed = true;
    if (watchCache.size > 0 && game.buildings.some(b => b.side !== 'red' && (b.type === 'torch' || b.type === 'campfire'))) {
      fuelDutyCache = game.settlers
        .filter(o => o.role === 'worker' && getDefinition('tools', o.tool) && getDefinition('tools', o.tool).family === 'axe' && !o.isPossessed)
        .sort((a, b) => a.id - b.id)[0] || null;
    }
  }
  return fuelDutyCache === s;
}

function nearbyEnemyThreat(s) {
  const golemRadius = GAME_CONFIG.ruins.golem.activationRadiusTiles * TILE_SIZE;
  const radius = Math.max(golemRadius, GAME_CONFIG.defense.workerAlarm);
  return someEnemyNear(s.x, s.y, radius, enemy => {
    if (enemy.hp <= 0 || enemy.ghostly ||
      (enemy.campGuard && !(game.raidActive && enemy.campId === game.raidCampId)) ||
      (enemy.ancientStoneGolem && (!enemy.golemActive || !enemy.attackTarget || enemy.attackTarget.hp <= 0))) return false;
    const threatRadius = enemy.ancientStoneGolem
      ? golemRadius
      : GAME_CONFIG.defense.workerAlarm;
    return Math.hypot(enemy.x - s.x, enemy.y - s.y) <= threatRadius;
  });
}

// How far a settler may go now: at night with no torch to be had, only the base (#257)
// A soldier covering them lets them go out without a torch
export function nightReach(s, target) {
  const hasTarget = target !== undefined;
  target = target || s || townHall;
  if (!isNight() || !needsTorches() || (s && ((isFisher(s) && fisherNightShift(s)) || s.torchInHand || onFuelDuty(s)))) return Infinity;
  if (getFreeStock('torches') > 0) return Infinity;
  if (s && hasActiveEscort(s) &&
      (hasTwoFreeRafts() || (hasTarget && getReachDistanceToResource(getSettlerReach(s), target) !== Infinity))) return Infinity;
  const angle = Math.atan2(target.y - townHall.y, target.x - townHall.x);
  return baseRadiusToward(angle, TILE_SIZE) + TILE_SIZE;
}

export function nightTravelPace(s) {
  if (!isNight() || !needsTorches()) return 1;
  const worker = s.role === 'worker'
    ? s
    : s.escortingId != null ? game.settlers.find(o => o.id === s.escortingId) : null;
  if (!worker || (isFisher(worker) && fisherNightShift(worker)) || (!worker.torchInHand && !hasActiveEscort(worker))) return 1;
  const angle = Math.atan2(worker.y - townHall.y, worker.x - townHall.x);
  const boundary = baseRadiusToward(angle, TILE_SIZE) + TILE_SIZE;
  return Math.hypot(worker.x - townHall.x, worker.y - townHall.y) > boundary
    ? config().drowsyPace
    : 1;
}

// Each tick: a new night counted, the morning puts torches out; who's awake out of the light takes a torch
export function tickNight() {
  if (game.gameMode !== 'endless') return;
  const night = isNight();
  if (night && !game.wasNight) { game.nightId = (game.nightId || 0) + 1; playSound('owl'); } // (#252)
  if (!night && game.wasNight) {
    playSound('dawn');
    someoneSays(game.settlers, getPlayerFaction().id, 'morning'); // (#252)
    for (const b of game.buildings) if (b.side !== 'red' && b.type === 'torch') b.lit = false;
    const resourceLists = new Set([
      ...Object.values(GAME_CONFIG.mapResources).map(def => game[def.list]),
      game.farmPlots,
      game.boars,
      game.blueprints
    ]);
    for (const list of resourceLists) for (const resource of list) delete resource.nightOrderBlocked;
    for (const s of game.settlers) {
      if (!s.torchReturnStorage) s.torchInHand = false;
      s.torchPickup = false;
      releaseEscort(s);
      s.today = {}; // (a new day to tell of, #279)
      // awake: hungry (#257: hunger stood still in its sleep)
      if (s.asleep) { s.asleep = false; if (getPlayerFaction().eats) s.hunger = Math.min(s.hunger ?? 1, 1); }
    }
  }
  game.wasNight = night;
}

// Settlers awake outside the light go to a storage for a crafted torch before heading back out.
export function fetchNightTorch(s, tick) {
  if (!isNight() || !needsTorches() || s.asleep || s.torchInHand ||
    s.isPossessed || !(onWatch(s) || onFuelDuty(s) || waveDue() || upForTents(s) || s.drowsy || s.temporary !== undefined)) return false;
  if (s.escortId && hasActiveEscort(s)) return false;
  if (s.escortId) releaseEscort(s);
  if (!s.torchPickup) {
    const lit = getLights().some(l => l.r > 0 && Math.hypot(l.x - s.x, l.y - s.y) < l.r * 0.8);
    const needsEscort = needsEscortForNightOrder(s, tick);
    if (s.torchNight === game.nightId && !needsEscort) return false;
    if (!(getFreeStock('torches') > 0) || s.torchNight === game.nightId) {
      const orders = s.role === 'worker' && s.drowsy
        ? tick.markedResources.filter(r => r.priority > 0 && !r.unreachableOrderBlocked)
        : [];
      if (orders.length && !game.blueprints.length && orders.every(r => r.raftRequired) && !hasTwoFreeRafts()) return false;
      if (lit && !needsEscort) return false;
      const escort = needsEscort ? findEscort(s, true) : null;
      if (escort) {
        s.escortId = escort.id;
        escort.escortingId = s.id;
        says(escort, 'nightEscort', true);
        return true;
      }
      return needsEscort && hasSelectedNightOrder(s);
    }
    if (s.carrying || lit) return false;
    s.torchPickup = true;
  }
  if (!(getFreeStock('torches') > 0)) { s.torchPickup = false; return false; }
  const storage = findNearestStorage(s);
  s.patrolTarget = null;
  if (!isAtStorage(s, storage)) {
    walkToStorage(s, storage, tick.dt);
    return true;
  }
  if (takeStock('torches', 1) !== 1) { s.torchPickup = false; return false; }
  s.torchPickup = false;
  s.torchInHand = true;
  s.torchNight = game.nightId;
  s.torchReturnStorage = { x: storage.x, y: storage.y };
  playSound('ignite', s);
  return true;
}

export function returnNightTorch(s, tick) {
  if (!s.torchInHand || !s.torchReturnStorage || s.carrying) return false;
  const hasEquipmentWork = !!s.targetEquipment || game.craftOrders.some(order => order.for === s || order.crafter === s) ||
    nightCraftOrderFor(s, tick);
  const stillNeeded = isNight() && (s.isPossessed || s.temporary !== undefined || onWatch(s) || onFuelDuty(s) ||
    waveDue() || upForTents(s) || nearbyEnemyThreat(s) || upForOrder(s, tick) || hasEquipmentWork);
  if (stillNeeded) return false;

  const origin = s.torchReturnStorage;
  const storage = origin.x === townHall.x && origin.y === townHall.y
    ? townHall
    : game.buildings.find(building => building.type === 'warehouse' && building.side !== 'red' &&
      building.x === origin.x && building.y === origin.y) || findNearestStorage(s);
  if (s.asleep) {
    s.asleep = false;
    s.sleepSpot = null;
    s.sleepAt = null;
    if (getPlayerFaction().eats) s.hunger = Math.min(s.hunger ?? 1, 1);
  }
  s.drowsy = false;
  if (!isAtStorage(s, storage)) {
    walkToStorage(s, storage, tick.dt);
    return true;
  }
  stock.torches += 1;
  storeInto(storage, 'torches', 1);
  s.torchInHand = false;
  s.torchNight = null;
  delete s.torchReturnStorage;
  playSound('deliver', s);
  return true;
}

// A wave coming at night: everyone woken (wakeSeconds before it)
export function waveDue() {
  return game.waveTimer <= config().wakeSeconds || isDefenseAlert();
}

// (#279) the enemy's tents or portals still standing at night: the soldiers stay up to go and break them, or
// with no soldiers, everyone
function upForTents(s) {
  if (!game.enemyTents.some(tent => !tent.campStructure) && !game.enemyTentBlueprints.length) return false;
  return isFighter(s) || !game.settlers.some(isFighter);
}

// (#279) the player ordered something done at night (a build, a marked resource, or a personal order): one it's for
// stays up to do it, slowly (drowsy, half its pace) and grumbling it wants to sleep
function upForOrder(s, tick) {
  if (s.isPossessed) return false;
  if (hasSelectedNightOrder(s)) return true;
  if (s.carrying && s.carrying.forBlueprint && game.blueprints.includes(s.carrying.forBlueprint)) {
    nightCrew(tick);
    return !s.carrying.forBlueprint.nightOrderBlocked;
  }
  if (s.drowsy && s.carrying) return true; // (what it was bringing, first)
  // torch posts alone: a soldier on watch builds those (build), no one's got up for them
  if (s.role === 'worker' && game.blueprints.length && game.blueprints.every(bp => bp.type === 'torch') &&
    !tick.markedResources.some(r => (r.priority || 0) > 0) && game.settlers.some(onWatch)) return false;
  return nightCrew(tick).has(s);
}

// (#279) who's up for the player's orders at night: one for each, not everyone. For each blueprint and
// each marked thing, the nearest one fit for it (a worker to build; one with the tool it needs for a
// resource; a fighter for a boar), one already up first. Worked out once a tick
/** @type {{ tick: number, crew: Set<object> }} */
let crewCache = { tick: -1, crew: new Set() };
function nightCrew(tick) {
  if (crewCache.tick === game.pathTick) return crewCache.crew;
  const crew = new Set();
  const previousTargets = new Map(game.settlers.map(o => [o, o.nightOrderTarget]));
  for (const o of game.settlers) delete o.nightOrderTarget;
  const free = game.settlers.filter(o => !o.isPossessed && !onWatch(o) && !o.escortingId &&
    o.temporary === undefined && !hasSelectedNightOrder(o) && !fishingAtZone(o));
  const reservedEscorts = new Set();
  const fits = (o, need) => {
    if (need === 'boar') return isFighter(o);
    if (o.role !== 'worker') return false;
    if (!need) return true;
    const tool = getDefinition('tools', o.tool);
    return !!tool && (tool.family || o.tool) === need;
  };
  const withinNightReach = (s, target) => {
    const reach = nightReach(s, target);
    return reach === Infinity || Math.hypot(target.x - townHall.x, target.y - townHall.y) <= reach;
  };
  const reserveEscortFor = (s, target) => {
    if (withinNightReach(s, target)) return;
    const escort = findEscort(s, true, reservedEscorts);
    if (escort && escort.escortingId !== s.id) reservedEscorts.add(escort.id);
  };
  /** @param {(settler: import('../../../engine/world/types.js').Settler) => boolean} canTake */
  const take = (x, y, need, target, canTake = () => true) => {
    const pick = free.filter(o => !crew.has(o) && fits(o, need) && canTake(o))
      .sort((a, b) => (a.asleep ? 1 : 0) - (b.asleep ? 1 : 0) ||
        (previousTargets.get(a) === target ? 0 : 1) - (previousTargets.get(b) === target ? 0 : 1) ||
        Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];
    if (pick) {
      crew.add(pick);
      if (target) {
        pick.nightOrderTarget = target;
        reserveEscortFor(pick, target);
      }
      return pick;
    }
    return null;
  };
  for (const bp of game.blueprints) {
    const builder = take(bp.x, bp.y, null, bp, s =>
      !s.onRaft && !s.raftTrip && (withinNightReach(s, bp) || !!findEscort(s, true, reservedEscorts))
    );
    if (builder || !isNight()) delete bp.nightOrderBlocked;
    else bp.nightOrderBlocked = true;
  }
  for (const r of tick.markedResources) {
    const markedBoar = game.boars.includes(r);
    if (!((r.priority || 0) > 0) || r.unreachableOrderBlocked) continue;
    if (markedBoar) {
      if (take(r.x, r.y, 'boar', r)) delete r.nightOrderBlocked;
      continue;
    }
    const def = GAME_CONFIG.mapResources[tick.resourceKind.get(r)];
    const need = def ? def.tool || null : null;
    const hasWorker = free.some(s => fits(s, need));
    const worker = take(r.x, r.y, need, r, s =>
      withinNightReach(s, r) || !!findEscort(s, true, reservedEscorts)
    );
    if (worker || !isNight() || !needsTorches() || getFreeStock('torches') > 0 || !hasWorker) {
      delete r.nightOrderBlocked;
    } else {
      r.nightOrderBlocked = true;
    }
  }
  crewCache = { tick: game.pathTick, crew };
  return crew;
}

// A settler's place is one of the eight tiles immediately around its shelter.
const SLEEP_NEIGHBOURS = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];
const HALL_SLEEP_NEIGHBOURS = SLEEP_NEIGHBOURS.concat(
  [-2, -1, 0, 1, 2].flatMap(d => [[d, -2], [d, 2]]),
  [-1, 0, 1].flatMap(d => [[-2, d], [2, d]])
);
function sleepSpotFor(s) {
  const occupied = (home, gx, gy) => game.settlers.some(o => {
    if (o === s || o.sleepAt !== home || !o.sleepSpot) return false;
    const tile = getGridPos(o.sleepSpot.x, o.sleepSpot.y);
    return tile.gx === gx && tile.gy === gy;
  });

  if (s.sleepAt && s.sleepSpot) {
    const homeAlive = s.sleepAt === townHall || game.buildings.includes(s.sleepAt);
    if (homeAlive) {
      const tile = getGridPos(s.sleepSpot.x, s.sleepSpot.y);
      const homeGrid = getGridPos(s.sleepAt.x, s.sleepAt.y);
      const radius = s.sleepAt === townHall ? 2 : 1;
      if (Math.abs(tile.gx - homeGrid.gx) <= radius && Math.abs(tile.gy - homeGrid.gy) <= radius &&
        (tile.gx !== homeGrid.gx || tile.gy !== homeGrid.gy) &&
        !isTileBlockedForSettler(tile.gx, tile.gy) && !occupied(s.sleepAt, tile.gx, tile.gy)) {
        if (game.pathTick - (s.sleepCheckTick ?? -999) < 30) {
          return { home: s.sleepAt, spot: s.sleepSpot };
        }
        const reachable = getSettlerReach(s);
        if (getReachSteps(reachable, tile.gx, tile.gy) !== -1) {
          s.sleepCheckTick = game.pathTick;
          return { home: s.sleepAt, spot: s.sleepSpot };
        }
      }
    }
  }

  const homes = game.buildings
    .filter(b => { const def = getDefinition('buildings', b.type) || {}; return b.side !== 'red' && (def.population || def.healPerSecond); })
    .sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y));
  const candidates = [...homes, townHall];
  const reachable = getSettlerReach(s);
  const canUse = (home, gx, gy) => {
    const spot = { x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 };
    if (isTileBlockedForSettler(gx, gy) || getReachSteps(reachable, gx, gy) === -1 || occupied(home, gx, gy)) return null;
    return spot;
  };

  for (const home of candidates) {
  const angle = Math.atan2(s.y - home.y, s.x - home.x) + ((s.id % 5) - 2) * 0.25;
    const grid = getGridPos(home.x, home.y);
    const desiredX = Math.cos(angle), desiredY = Math.sin(angle);
    let best = null, bestScore = Infinity;
    for (const [dx, dy] of (home === townHall ? HALL_SLEEP_NEIGHBOURS : SLEEP_NEIGHBOURS)) {
      const gx = grid.gx + dx, gy = grid.gy + dy, spot = canUse(home, gx, gy);
      if (!spot) continue;
      const steps = getReachSteps(reachable, gx, gy);
      const directionPenalty = 1 - (dx * desiredX + dy * desiredY) / Math.hypot(dx, dy);
      const score = steps * TILE_SIZE + directionPenalty * TILE_SIZE;
      if (score < bestScore) { best = spot; bestScore = score; }
    }
    if (best) { s.sleepCheckTick = game.pathTick; return { home, spot: best }; }
  }
  return null;
}

// At night (a behaviour, early): to bed, unless on watch, on fuel duty, possessed or with a wave coming
export function sleepAtNight(s, tick) {
  s.nightResting = false;
  const night = isNight();
  const wave = night ? waveDue() : false;
  const watching = night ? onWatch(s) : false;
  const fuel = night && !watching ? onFuelDuty(s) : false;
  const ordered = night && !wave && !watching && !fuel && upForOrder(s, tick);
  s.drowsy = ordered;
  const escortedWorker = s.escortingId != null && game.settlers.find(o => o.id === s.escortingId);
  const escortDuty = !!escortedWorker && escortedWorker.escortId === s.id && escortedWorker.role === 'worker' &&
    escortedWorker.hp > 0 && !escortedWorker.isPossessed && !escortedWorker.torchInHand && upForOrder(escortedWorker, tick);
  if (!ordered && !escortDuty && !watching && !fuel && !wave && !upForTents(s)) {
    releaseEscort(s);
    s.torchPickup = false;
  }
  if (ordered && !s.asleep && game.pathTick - (s.grumbledAt || -1e9) > 60 * 25 && says(s, 'sleepy')) s.grumbledAt = game.pathTick; // (once said, not again for a while)
  const hasEquipmentWork = !!s.targetEquipment || game.craftOrders.some(order => order.for === s || order.crafter === s) ||
    nightCraftOrderFor(s, tick);
  const threat = wave || tick.isWaveActive || nearbyEnemyThreat(s);
  const duty = watching || fuel;
  const hasNightWork = s.isPossessed || s.temporary !== undefined || upForTents(s) || ordered || escortDuty ||
    hasEquipmentWork || fishingAtZone(s);
  const awake = !night || threat || duty || hasNightWork;
  const nightDeliveryOnly = ordered && !!s.carrying && !hasSelectedNightOrder(s) && !escortDuty && !upForTents(s) &&
    !hasEquipmentWork && !fishingAtZone(s);
  s.nightResting = night && !threat && !duty && (!hasNightWork || nightDeliveryOnly);
  if (awake) {
    s.sleepSpot = null; // (a new one when it goes to bed again, from where it is then)
    if (s.asleep) {
      s.asleep = false;
      if (night && wave) { s.orderBubble = { icon: 'warn', until: game.pathTick + 120 }; playSound('alarm'); } // (woken for the wave)
      if (getPlayerFaction().eats) s.hunger = Math.min(s.hunger ?? 1, 1);
    }
    // on watch: walking the edge, or by the campfire (its pastime for the night)
    if (watching && !tick.isWaveActive && (!s.idle || (s.idle.act !== 'patrolEdge' && s.idle.act !== 'campfire'))) {
      let free = s.id % 2 ? freeCampfireSeat(s) : null; // (#298: a seat at it free, or on patrol)
      if (!free && s.id % 2 && hasCampfireFuel()) free = freeCampfireSeat(s, true);
      s.idle = free ? { act: 'campfire', left: 999, spot: { x: free.fire.x, y: free.fire.y }, partnerId: null, seat: free.seat } : { act: 'patrolEdge', left: 999, spot: null, partnerId: null };
    }
    return false;
  }
  if (tick.isWaveActive) return false;
  const blockedBlueprintLoad = s.carrying?.forBlueprint?.nightOrderBlocked;
  if (s.carrying && !blockedBlueprintLoad) { s.nightResting = true; return false; } // (its load home first)
  if (night && s.raftTrip?.stage === 'working' && !s.isPossessed) {
    const trip = s.raftTrip;
    returnRaftToDock(s);
    if (s.raftTrip !== trip) {
      if (s.asleep) {
        s.asleep = false;
        s.sleepSpot = null;
        if (getPlayerFaction().eats) s.hunger = Math.min(s.hunger ?? 1, 1);
      }
      return true;
    }
  }
  s.patrolTarget = null;
  // Fast path: already asleep at a still-valid, unblocked shelter spot — skip full BFS reach & building sort
  if (s.asleep && s.sleepAt && s.sleepSpot &&
    (s.sleepAt === townHall || game.buildings.includes(s.sleepAt)) &&
    Math.hypot(s.sleepSpot.x - s.x, s.sleepSpot.y - s.y) <= 12) {
    const tile = getGridPos(s.sleepSpot.x, s.sleepSpot.y);
    if (!isTileBlockedForSettler(tile.gx, tile.gy)) {
      const mend = (getDefinition('buildings', s.sleepAt.type) || {}).healPerSecond || config().sleepHealPerSecond;
      if (s.hp < s.maxHp) s.hp = Math.min(s.maxHp, s.hp + mend * tick.dt);
      playWorkSound(s, 'snore', 3 + (s.id % 3)); // (#252)
      return true;
    }
  }
  const assignment = sleepSpotFor(s);
  if (!assignment) { s.sleepSpot = null; s.sleepAt = null; s.asleep = true; return true; }
  const { home, spot } = assignment;
  // (#279) a corpse lying by where it sleeps: taken away first (carryCorpse takes it on to the heap)
  if (!s.asleep && clearSleepingPlace(s, home, tick)) return true;
  s.sleepSpot = spot;
  s.sleepAt = home;
  const sleepTolerance = Math.max(12, Math.min(s.radius || 0, 13) * 2);
  if (Math.hypot(s.sleepSpot.x - s.x, s.sleepSpot.y - s.y) > sleepTolerance) {
    if (home === townHall && Math.hypot(townHall.x - s.x, townHall.y - s.y) > townHall.radius + 40) moveSettlerToTownHall(s, s.speed, tick.dt);
    else moveEntityTowards(s, s.sleepSpot.x, s.sleepSpot.y, s.speed, false, tick.dt);
    return true;
  }
  if (!s.asleep && Math.random() < 0.3) says(s, 'sleep'); // (#252)
  releaseEscort(s);
  s.asleep = true;
  // sleep mends it (#279): as its shelter would (the town hall: sleepHealPerSecond)
  const mend = (getDefinition('buildings', home.type) || {}).healPerSecond || config().sleepHealPerSecond;
  if (s.hp < s.maxHp) s.hp = Math.min(s.maxHp, s.hp + mend * tick.dt);
  playWorkSound(s, 'snore', 3 + (s.id % 3)); // (#252)
  return true;
}

// A corpse by its shelter (within sleepCorpseTiles), no one else going for it: it goes and picks it up.
// True while it does
function clearSleepingPlace(s, home, tick) {
  const reach = config().sleepCorpseTiles * TILE_SIZE;
  const taken = new Set(game.settlers.filter(o => o !== s).map(o => o.corpseTarget).filter(Boolean));
  let corpse = s.corpseTarget && game.corpses.includes(s.corpseTarget) ? s.corpseTarget : null;
  if (!corpse) corpse = game.corpses.filter(c => !taken.has(c) && Math.hypot(c.x - home.x, c.y - home.y) < reach)
    .sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y))[0] || null;
  s.corpseTarget = corpse;
  if (!corpse) return false;
  if (Math.hypot(corpse.x - s.x, corpse.y - s.y) > 14) { moveEntityTowards(s, corpse.x, corpse.y, s.speed, false, tick.dt); return true; }
  game.corpses.splice(game.corpses.indexOf(corpse), 1);
  s.carrying = { type: 'corpse', amount: 1, corpse };
  s.corpseTarget = null;
  s.haulWalk = 0;
  return true;
}

// At dusk and through the night, a worker lights the torch posts (postFirewood each)
export function lightTorches(s, tick) {
  if (s.role !== 'worker' || s.isPossessed || tick.isWaveActive || s.asleep) return false;
  const phase = getDayPhase();
  if (phase !== 'evening' && phase !== 'night') return false;
  const load = s.carrying && s.carrying.forTorch ? s.carrying : null;
  const want = b => b.side !== 'red' && b.type === 'torch' && !b.lit && !game.settlers.some(o => o !== s && o.carrying && o.carrying.forTorch === b);
  if (!load) {
    if (s.carrying || (stock.firewood || 0) < config().postFirewood) return false;
    const post = game.buildings.filter(want).sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y))[0];
    if (!post || game.settlers.some(o => o !== s && o.torchTarget === post)) return false;
    s.torchTarget = post;
    s.patrolTarget = null;
    return fetchFromStorage(s, 'firewood', tick.dt, () => { s.carrying = { type: 'firewood', amount: takeStock('firewood', config().postFirewood), forTorch: post }; s.torchTarget = null; });
  }
  const post = load.forTorch;
  if (!game.buildings.includes(post) || post.side === 'red' || post.lit) { delete load.forTorch; return false; } // (back to the stock)
  s.patrolTarget = null;
  if (Math.hypot(post.x - s.x, post.y - s.y) > TILE_SIZE) { moveEntityTowards(s, post.x, post.y, s.speed, false, tick.dt); return true; }
  faceTowards(s, post.x, post.y);
  post.lit = true;
  playSound('ignite', post);
  s.carrying = null;
  return true;
}

// A soldier covering a settler who has no torch: follows them into the dark, releasing on a wave or alert
export function escortSettler(s, tick) {
  if ((s.role !== 'soldier' && s.role !== 'archer') || s.isPossessed || s.towerAssignment || !s.escortingId ||
    s.carrying || tick.isWaveActive || waveDue() || upForTents(s) || isDefenseAlert()) {
    if (s.escortingId) releaseEscort(s);
    return false;
  }
  const w = game.settlers.find(o => o.id === s.escortingId);
  if (!w || w.role !== 'worker' || w.torchInHand || w.escortId !== s.id || w.hp <= 0 || w.isPossessed || !upForOrder(w, tick)) {
    releaseEscort(s);
    return false;
  }
  s.drowsy = false;
  if (s.asleep) {
    s.asleep = false;
    s.sleepSpot = null;
    s.sleepAt = null;
    if (getPlayerFaction().eats) s.hunger = Math.min(s.hunger ?? 1, 1);
  }
  const range = (GAME_CONFIG.idle && GAME_CONFIG.idle.guardRange) || 120;
  s.patrolTarget = null;
  s.idle = null;
  const fromHall = Math.max(1, Math.hypot(w.x - townHall.x, w.y - townHall.y));
  const spot = {
    x: w.x + (townHall.x - w.x) / fromHall * range,
    y: w.y + (townHall.y - w.y) / fromHall * range
  };
  const distance = Math.hypot(spot.x - s.x, spot.y - s.y);
  const d = Math.hypot(w.x - s.x, w.y - s.y);
  if (s.escortFollowing ? distance > range * 0.2 : distance > range * 0.4) {
    s.escortFollowing = true;
    moveEntityTowards(s, spot.x, spot.y, w.speed, false, tick.dt, true);
  } else {
    s.escortFollowing = false;
    if (d > range * 0.1) faceTowards(s, w.x + (w.x - townHall.x), w.y + (w.y - townHall.y));
  }
  return true;
}
