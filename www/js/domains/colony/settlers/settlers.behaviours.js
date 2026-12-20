// Settler AI.
//
// Every tick update() runs SETTLER_BEHAVIOURS for each settler, in order. A behaviour looks at the
// settler and either takes over its tick (does something and returns true — later behaviours don't run
// for this settler this tick) or passes (returns false). To change priorities, reorder the list; to add
// a behaviour, write a function (settler, tick) => boolean and put it where it belongs in the list.
//
// `tick` holds what's shared by all settlers within one tick (see createSettlerTick), including the
// assignment counters that keep settlers from piling onto the same job.
//
// The behaviours themselves live with their mechanic (domains/*/*.behaviours.js); here are the list and
// the ones every settler has, whatever its job: being possessed, relief, wandering.

import { GAME_CONFIG } from '../../../content/configs/index.js';
import { BORDER_MARGIN, TILE_SIZE, forEachInRect, game, getGridPos, listStamp, rand, townHall, worldEpoch } from '../../../engine/world/index.js';
import { deliverCarrying, deliverWhenNothingToDo, hasRoomToCarry, haulPiles, haulPilesFirst, moveSettlerToTownHall } from '../storage/index.js';
import { breakOutOfSealedBase, build, collectSmelterIron, deliverMaterials, deliverToSmelter, findDoorBlockers, isBaseSealed, isTileOccupied, repairBuilding, repairTownHall, supplySmelter } from '../../economy/building/index.js';
import { getFishingSpots, getTerritoryBox, hasFog, inEnemyTerritory, inReliefZone, isNight, isVisible, reliefZoneSpot } from '../../world/index.js';
import { getMapResourceKind, getWorkPriority, getWorkableResources, harvest, harvestMarked, updateMarkedResourceAccess } from '../../economy/gathering/index.js';
import { healAtTent, isShelter, repairTent, treatWounded } from '../../conflict/healing/index.js';
import { clampEntityToBounds, getReachSteps, getSettlerReach, isTileBlockedForSettler, isTownHallFootprintTile, moveEntityTowards, moveEntityTowardsFoot, rescueSettlerFromResource, returnRaftToDock, tickRaftTrip } from '../../../engine/movement/index.js';
import { clearEnemyTents, engageEnemy, escortGatherers, fightEnemies, followCommand, holdPost, restockQuiver, isDefenseAlert, isInSafeArea, shelterFromEnemy, strikeBack } from '../../conflict/combat/index.js';
import { isStunned, panic, playerMedicKeepsBack } from '../../conflict/morale/index.js';
import { collectWorms, emptyFishTrap, fish } from '../../economy/fishing/index.js';
import { assignTowerArchers, guardTower } from '../../conflict/towers/index.js';
import { farmerGathersGrass, fertilize, findZoneBlockers, pickApples, tendFarmZones, waterCrops } from '../../economy/farming/index.js';
import { chopFirewood, cook } from '../../economy/cooking/index.js';
import { collectBones, corpsesToGraves, followMaster, necromancy, workGrave } from '../../factions/undead/index.js';
import { carryCaptive, catchForCage, eatCorpse, goToSacrifice, tendCorpses } from '../../factions/demons/index.js';
import { craftItem, equip, isRangedWeapon } from '../equipment/index.js';
import { perf, perfMark } from '../../../app/index.js';
import { followOrder } from './settlers.orders.js';
import { IDLE_ACTIVITIES, cleanDung, idlePastime } from './settlers.idle.js';
import { carryCorpse, haulCorpses } from './settlers.corpses.js';
import { goEat } from './settlers.meals.js';
import { isPet, petKindOf } from './settlers.rules.js';
import { tauntOnSight } from './settlers.voices.js';
import { feedPet, tickPet } from '../pets/index.js';
import { escortSettler, fetchNightTorch, lightTorches, nightReach, nightTravelPace, onWatch, prepareSelectedNightOrder, returnNightTorch, sleepAtNight } from './settlers.night.js';
import { captainArms, captainOrders, foremanOrders } from './settlers.commanders.js';
import { baitTrap } from '../../economy/hunting/index.js';
import { raidOrders, restWhileRaid } from '../../../modes/endless/index.js';

// (#322) What the settlers may work, and which of it is marked or in the way, was worked out afresh every tick: every list of
// things looked through over the whole base's land (tens of thousands of tiles' buckets), sixty times a second. It's kept now,
// and made again when a list of things (or the buildings, or a zone) has changed, and anyway every RESOURCES_EVERY ticks (the
// marks, a boar's step in or out of sight, a plot ripe...)
const RESOURCES_EVERY = 10;
/** @type {{ tick: number, epoch: number, stamps: any[], state: any } | null} */
let resourceCache = null;
const resourceLists = () => [...Object.values(GAME_CONFIG.mapResources).map(def => game[def.list]), game.corpses, game.buildings, game.farmZones, game.waterTiles];
function resourceState() {
  const stamps = resourceLists().flatMap(listStamp);
  const kept = resourceCache;
  if (kept && kept.epoch === worldEpoch() && game.pathTick >= kept.tick && game.pathTick - kept.tick < RESOURCES_EVERY &&
    stamps.length === kept.stamps.length && stamps.every((v, i) => v === kept.stamps[i])) return kept.state;
  // which GAME_CONFIG.mapResources kind each resource is, so canSettlerHarvest() doesn't scan every list
  // (#299: those to be worked, by the list each came from; another one asked about found out then)
  const kindOfList = new Map(Object.entries(GAME_CONFIG.mapResources).map(([kind, def]) => [game[def.list], kind]));
  const known = new Map();
  // (#299) only on the base's land: settlers work nowhere else
  const allResources = getWorkableResources((r, list) => known.set(r,
    kindOfList.get(list) || (list === game.corpses && r.boarSkeleton ? 'boar_skeleton' : null)));
  const resourceKind = { get: r => { if (!known.has(r)) known.set(r, getMapResourceKind(r)); return known.get(r); } };
  // player-marked resources, then anything blocking a door (worked as if marked with priority 1)
  const doorBlockers = findDoorBlockers(allResources, resourceKind);
  const zoneBlockers = findZoneBlockers(allResources, resourceKind);
  const markedResources = allResources.filter(r => (r.priority || 0) > 0 || doorBlockers.has(r) || zoneBlockers.has(r));
  markedResources.sort((a, b) => getWorkPriority(b) - getWorkPriority(a));
  const state = { allResources, resourceSet: new Set(allResources), resourceKind, doorBlockers, markedResources, activeWaterSpots: fishingSpots() };
  resourceCache = { tick: game.pathTick, epoch: worldEpoch(), stamps, state };
  return state;
}

export function createSettlerTick(dt) {
  const { allResources, resourceSet, resourceKind, doorBlockers, markedResources, activeWaterSpots } = resourceState();

  const defendersCount = game.settlers.filter(s => s.weapon !== 'fist').length;
  const activeEnemies = game.enemies.filter(en => !en.ancientStoneGolem &&
    (!en.campGuard || (game.raidActive && en.campId === game.raidCampId)));
  const grassByPosition = new Map(game.grassList.map(grass => [`${grass.x},${grass.y}`, grass]));
  const reliefGrassReservations = new Set();
  for (const settler of game.settlers) {
    if (!settler.reliefGrass || (settler.reliefGrassUntilTick || 0) <= game.pathTick) continue;
    const grass = grassByPosition.get(`${settler.reliefGrass.x},${settler.reliefGrass.y}`);
    if (grass) reliefGrassReservations.add(grass);
  }
  const activeEnemyTents = game.enemyTents.filter(tent => tent.waveActive &&
    (!tent.campStructure || (game.raidActive && tent.campId === game.raidCampId)));
  const waveEnemies = activeEnemies.filter(en => en.fromWave || en.waveSummoned);
  const pendingRaftEnemies = game.enemyRafts.some(raft => raft.units.some(enemy => enemy.hp > 0 && !enemy.prepWave));
  const waveEnemiesToFight = waveEnemies.filter(enemy => !enemy.summoned).length;
  const hasWaveCombat = waveEnemies.some(enemy => enemy.hp > 0 && !enemy.prepWave) ||
    (game.portalQueue || []).length > 0 || pendingRaftEnemies ||
    (!game.wavePreparation && activeEnemyTents.some(tent => tent.summonsLeft > 0));

  return {
    dt,
    isWaveActive: activeEnemies.some(enemy => enemy.hp > 0 && !enemy.prepWave) || (game.portalQueue || []).length > 0 ||
      pendingRaftEnemies || (!game.wavePreparation && activeEnemyTents.length > 0), // active wave structures remain an active threat
    hasWaveCombat,
    tents: game.buildings.filter(b => b.side !== 'red' && isShelter(b)), // tents or graves
    allResources,
    resourceSet,
    resourceKind,
    markedResources,
    doorBlockers,
    reliefGrassReservations,
    // every way out of the base through its doors is blocked: soldiers break the blockers
    baseSealed: doorBlockers.size > 0 && isBaseSealed(),
    workerAssignments: new Map(),    // marked resource -> settlers on it this tick
    blueprintAssignments: new Map(), // blueprint -> builders on it this tick (max 3)
    repairAssignments: new Map(),    // building -> repairers on it this tick (max 2)
    plantAssignments: new Set(),     // farm zone tiles a farmer is planting this tick
    patients: new Set(),             // settlers a medic is treating this tick
    fruitAssignments: new Set(),     // fruit trees someone is picking this tick
    wormAssignments: new Set(),      // corpses a fisher is taking worms off this tick
    wateringAssignments: new Set(),  // crops a farmer is watering this tick
    fertilizeAssignments: new Set(), // wheat plots a farmer is bringing dung to this tick
    dungAssignments: new Set(),      // dung piles a settler is going to carry to a compost heap this tick
    trapAssignments: new Set(),      // fish traps being emptied this tick
    heapTakers: new Map(),           // compost heap -> farmers going to take dung from it this tick
    raiseAssignments: new Set(),     // corpses a necromancer is raising (or a demon eating) this tick
    markedAssignments: new Map(),    // enemy the player pointed at -> soldiers going for it this tick
    meleeOn: new Map(),              // enemy -> settlers assigned melee approach slots this tick (#208)
    meleeAngles: new Map(),          // enemy -> the shared angle of this tick's approach ring
    meleeFighting: new Map(),        // enemy -> settlers already in melee reach this tick
    blightAssignments: new Set(),    // marked tiles a necromancer is blighting this tick
    idleFarmer: null,                // the farmer farmerGathersGrass is finding grass for
    // (not one with a fish trap on it, #248)
    // (#299: looked for on the base's land only, not through a continent's sea)
    activeWaterSpots,
    assignedFishersCount: 0,
    defendersCount,
    // tents are cleared in stages: soldiers, then tool users, then anyone else
    workersHelpTents: defendersCount === 0,
    // Once the first wave group is nearly gone (or all enemies are gone), clear its active spawners.
    tentAssault: !game.wavePreparation && activeEnemyTents.length > 0 &&
      !(game.portalQueue || []).length && !pendingRaftEnemies && waveEnemiesToFight <= 5
  };
}

// Only player-marked fishing zones are worked; they may be anywhere outside an enemy camp.
function fishingSpots() {
  return getFishingSpots().filter(w => !inEnemyTerritory(w.x, w.y) &&
    !game.buildings.some(b => b.x === w.x && b.y === w.y));
}

// Housekeeping every settler gets each tick, before any behaviour
export function prepareSettler(s, dt) {
  s.aimVx = 0;
  s.aimVy = 0;
  s.nightResting = false;
  clampEntityToBounds(s);
  // (#279) a worker with a weapon is a soldier (with a bow, an archer); a foreman takes no weapon: one it has
  // goes back to the store
  if (s.weapon !== 'fist' && s.temporary === undefined) {
    if (s.whistle) { if (!s.targetEquipment && game.gameMode === 'endless') s.targetEquipment = { weapon: 'fist', role: 'worker', keep: true }; }
    else if (s.role === 'worker') s.role = isRangedWeapon(s.weapon) ? 'archer' : 'soldier';
  }
  rescueSettlerFromResource(s);
  if (s.attackCooldown > 0) { s.attackCooldown -= dt; if (s.attackCooldown < 1e-6) s.attackCooldown = 0; } // (#326, 27.10, 16: 0.4 s less 24 steps left a hair over 0, a step lost a blow)
  if (s.weapon === 'rifle' && game.gameMode === 'battle' && (s.rifleAmmo || 0) <= 0 && s.attackCooldown === 0) {
    s.rifleAmmo = GAME_CONFIG.weapons.rifle.combat.magazine;
  }
  s.nightTravelPace = nightTravelPace(s);
  if (s.towerAttackCooldown > 0) s.towerAttackCooldown -= dt;
}

// ---- The possessed settler
// Its AI is off: it doesn't work, heal or even hit back by itself. The player moves it (see update())
// and taps things to give it an order (see orderPossessed()): it walks there and does what it can with
// what it has in hand. Moving it by hand cancels the order. Gear the player picked is still fetched.
export function playerControlled(s, tick) {
  if (!s.isPossessed) return false;
  if (s.asleep) s.asleep = false; // (#279: possessed asleep, it walked about lying down)
  if (s.targetEquipment) return equip(s, tick);
  if (s.order && !followOrder(s, tick)) s.order = null;
  return true;
}

const SELECTED_RESOURCE_ORDERS = new Set(['harvest', 'apples', 'coconuts']);

function followSelectedResource(s, tick) {
  if (s.isPossessed || !SELECTED_RESOURCE_ORDERS.has(s.order?.kind)) return false;
  if (s.targetEquipment) return equip(s, tick);
  if (s.asleep) s.asleep = false;
  if (!followOrder(s, tick)) { s.order = null; return false; }
  s.patrolTarget = null;
  return true;
}

// ---- Relief

// A settler that needs to go (see the meals in update) walks off to a quiet spot away from the buildings,
// near grass if there's some, waits a moment and leaves dung there
export function relieve(s, tick) {
  if (!s.needsRelief || s.isPossessed || isDefenseAlert() || tick.isWaveActive || s.towerAssignment) return false;
  const relief = GAME_CONFIG.relief;
  if (!s.reliefSpot) {
    const zoneSpot = reliefZoneSpot(s, z => safeFromActiveRuinGolem(z) && canReach(s, z));
    if (zoneSpot) {
      s.reliefSpot = zoneSpot;
      s.reliefGrass = null;
      s.reliefGrassUntilTick = 0;
    } else {
      s.reliefSpot = findReliefSpot(s, tick); // (a relief zone with room first, #279)
    }
  }
  const spot = s.reliefSpot;
  if (s.reliefGrass) {
    const grass = game.grassList.find(g => g.x === s.reliefGrass.x && g.y === s.reliefGrass.y);
    if (grass) {
      s.reliefGrassUntilTick = game.pathTick + Math.ceil(relief.giveUpSeconds * 60);
      tick.reliefGrassReservations.add(grass);
    }
  }
  s.patrolTarget = null;
  if (Math.hypot(spot.x - s.x, spot.y - s.y) > 12) {
    s.reliefWalk = (s.reliefWalk || 0) + tick.dt;
    // can't get there (walled off since, or stuck): another spot, and after a few, right where it is (#200)
    if (s.reliefWalk > relief.giveUpSeconds || (game.pathTick % 30 === 0 && !canReach(s, spot))) {
      s.reliefTries = (s.reliefTries || 0) + 1;
      (s.reliefAvoid = s.reliefAvoid || []).push(spot);
      if (s.reliefTries >= relief.maxTries) {
        s.reliefSpot = { x: s.x, y: s.y };
        s.reliefGrass = null;
        s.reliefGrassUntilTick = 0;
      } else {
        s.reliefSpot = findReliefSpot(s, tick);
      }
      s.reliefWalk = 0;
      return true;
    }
    moveEntityTowards(s, spot.x, spot.y, s.speed, false, tick.dt);
    s.reliefTimer = 0;
    return true;
  }
  s.reliefTimer = (s.reliefTimer || 0) + tick.dt;
  s.relievingAt = game.pathTick; // (at it this tick: the censor shows only while it is, #298)
  if (s.reliefTimer >= relief.seconds) {
    game.dung.push({ x: s.x, y: s.y, age: 0, by: s, byLeft: false, inZone: inReliefZone(s.x, s.y) }); // (in a zone: not smeared, #279)
    s.needsRelief = false; s.meals = 0; s.reliefSpot = null; s.reliefTimer = 0;
    s.reliefWalk = 0; s.reliefTries = 0; s.reliefAvoid = null;
  }
  return true;
}

// The settler can walk to that point from where it is now
function canReach(s, p) {
  const g = getGridPos(p.x, p.y);
  return getReachSteps(getSettlerReach(s), g.gx, g.gy) !== -1;
}

function safeFromActiveRuinGolem(p) {
  const radius = GAME_CONFIG.ruins.golem.activationRadiusTiles * TILE_SIZE;
  return !game.enemies.some(golem => {
    if (!golem.ancientStoneGolem || !golem.golemActive) return false;
    const home = golem.golemHome || golem;
    return Math.hypot(p.x - home.x, p.y - home.y) <= radius;
  });
}

// The nearest spot the settler can walk to that's far enough from every building (and the town hall):
// grass first, then any free tile; where it stands if there's none. Spots it gave up on are left out
export function findReliefSpot(s, tick) {
  const minDist = GAME_CONFIG.relief.awayFromBuildings * TILE_SIZE;
  const away = p => Math.hypot(p.x - townHall.x, p.y - townHall.y) >= minDist + townHall.radius &&
    game.buildings.every(b => Math.hypot(p.x - b.x, p.y - b.y) >= minDist);
  const reach = getSettlerReach(s);
  const reachable = p => { const g = getGridPos(p.x, p.y); return getReachSteps(reach, g.gx, g.gy) !== -1; };
  // not where it already couldn't get to
  const tried = p => (s.reliefAvoid || []).some(a => Math.hypot(a.x - p.x, a.y - p.y) < TILE_SIZE * 2);
  const nearest = list => list.filter(p => away(p) && reachable(p) && safeFromActiveRuinGolem(p) && !tried(p))
    .sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y))[0];
  // beside a grass tuft, not on it
  const byGrass = nearest(game.grassList.map(grass => ({ x: grass.x + TILE_SIZE, y: grass.y, grass }))
    .filter(p => !isTileOccupied(p.x, p.y)));
  if (byGrass) {
    s.reliefGrass = { x: byGrass.grass.x, y: byGrass.grass.y };
    s.reliefGrassUntilTick = game.pathTick + Math.ceil(GAME_CONFIG.relief.giveUpSeconds * 60);
    tick?.reliefGrassReservations?.add(byGrass.grass);
    return { x: byGrass.x, y: byGrass.y };
  }
  s.reliefGrass = null;
  s.reliefGrassUntilTick = 0;
  const tiles = [];
  for (let gy = BORDER_MARGIN; gy < game.ROWS - BORDER_MARGIN; gy += 2) {
    for (let gx = BORDER_MARGIN; gx < game.COLS - BORDER_MARGIN; gx += 2) {
      const p = { x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 };
      if (!isTileOccupied(p.x, p.y)) tiles.push(p);
    }
  }
  return nearest(tiles) || { x: s.x, y: s.y };
}

// Nothing else to do: between waves a pastime (settlers.idle.js), else wander near the town hall (shown
// with an idle icon, see render())
export function patrol(s, tick) {
  if (game.gameMode === 'battle') return true; // nothing to wander around: stand
  // caught outside the base when the alert starts, or at night with no torch (#257): straight back
  const nightPatrol = s.idle && s.idle.act === 'patrolEdge';
  // Edge patrol waypoints already follow the directional night limit; checking the current angle here
  // sends a guard back to the hall while it moves between sectors with different radii.
  if (!isInSafeArea(s.x, s.y) || (!nightPatrol && Math.hypot(s.x - townHall.x, s.y - townHall.y) > nightReach(s))) {
    s.patrolTarget = null;
    moveSettlerToTownHall(s, s.speed, tick.dt);
    return true;
  }
  if (game.gameMode === 'endless' && !tick.isWaveActive && !isDefenseAlert() && !s.isPossessed && idlePastime(s, tick)) return true;
  if (s.idle && s.idle.act !== 'wander') s.idle = null;
  s.swaying = false;
  const reach = getSettlerReach(s);
  const targetGrid = s.patrolTarget && getGridPos(s.patrolTarget.x, s.patrolTarget.y);
  if (!targetGrid || Math.hypot(s.x - s.patrolTarget.x, s.y - s.patrolTarget.y) < 15 ||
      isTownHallFootprintTile(targetGrid.gx, targetGrid.gy) ||
      isTileBlockedForSettler(targetGrid.gx, targetGrid.gy) || getReachSteps(reach, targetGrid.gx, targetGrid.gy) === -1) {
    s.patrolTarget = null;
    // a reachable spot round the hall it can stand on (not on spikes, a wall, a tree...)
    for (let tries = 0; tries < 8; tries++) {
      let ang = rand() * Math.PI * 2;
      let dist = 30 + rand() * 120;
      let px = townHall.x + Math.cos(ang) * dist;
      let py = townHall.y + Math.sin(ang) * dist;
      const g = getGridPos(px, py);
      if (isTownHallFootprintTile(g.gx, g.gy) || isTileBlockedForSettler(g.gx, g.gy) ||
          getReachSteps(reach, g.gx, g.gy) === -1) continue;
      s.patrolTarget = { x: g.gx * TILE_SIZE + 15, y: g.gy * TILE_SIZE + 15 };
      break;
    }
  }
  if (!s.patrolTarget) return true;
  moveEntityTowards(s, s.patrolTarget.x, s.patrolTarget.y, s.speed * 0.5, false, tick.dt);
  return true;
}

// Order = priority: the first behaviour that takes a settler's tick wins.
// (#314) One let go (#326: a pet too) walks to the town hall and is gone there (taken off the list after the tick: leftColony)
function leaveColony(s, tick) {
  if (!s.leaving) return false;
  s.leaveTo = { x: townHall.x, y: townHall.y };
  moveEntityTowards(s, townHall.x, townHall.y, s.speed, false, tick.dt);
  if (Math.hypot(townHall.x - s.x, townHall.y - s.y) < townHall.radius + 30) s.leftColony = true;
  return true;
}

export const SETTLER_BEHAVIOURS = [
  leaveColony,
  playerControlled,
  equip,
  raidOrders, // (a raid on an enemy camp, #255: the party...)
  restWhileRaid, // (...and the base resting)
  panic,
  prepareSelectedNightOrder,
  followCommand, // (#326: the player's orders by tap, in Endless)
  followSelectedResource,
  shelterFromEnemy,
  strikeBack,
  escortSettler, // (#279: an assigned escort takes priority over routine duties)
  followMaster, // (#326: a necromancer's zombie keeps by it)
  returnNightTorch,
  sleepAtNight,
  fetchNightTorch,
  carryCaptive,
  captainOrders,
  captainArms, // (#279: weapons lent before a wave, back after)
  goToSacrifice,
  collectSmelterIron,
  supplySmelter,
  deliverToSmelter,
  guardTower,
  craftItem,
  repairTownHall,
  repairBuilding,
  goEat,
  feedPet, // (#314: a hungry pet fed)
  foremanOrders,
  harvestMarked, // (the player's marks before the chores, #298)
  cook,
  fertilize,
  cleanDung,
  tendCorpses,
  corpsesToGraves,
  carryCorpse,
  chopFirewood,
  lightTorches,
  baitTrap,
  deliverMaterials,
  deliverCarrying,
  repairTent,
  eatCorpse,
  healAtTent,
  treatWounded,
  medicKeepsBack,
  necromancy,
  restockQuiver,
  catchForCage, // (before holdPost: a soldier on its post goes for one to cage too, #250)
  holdPost,
  fightEnemies,
  breakOutOfSealedBase,
  clearEnemyTents,
  relieve,
  build,
  haulCorpses,
  haulPilesFirst, // (piles carried in before gathering on, #279)
  emptyFishTrap,
  collectWorms,
  fish,
  pickApples,
  harvest,
  tendFarmZones,
  waterCrops,
  farmerGathersGrass,
  collectBones,
  escortGatherers,
  deliverWhenNothingToDo,
  haulPiles,
  patrol
];

// (#298) one up at night for the player's order does that and nothing else: selected or marked work, the build,
// bringing it what it needs; the rest (cooking, firewood, gathering what wasn't marked...) waits for the day
const NIGHT_ORDER_ONLY = new Set([playerControlled, prepareSelectedNightOrder, followCommand, followSelectedResource, raidOrders, restWhileRaid, panic, strikeBack, sleepAtNight,
  fetchNightTorch, escortSettler, returnNightTorch, deliverMaterials, deliverCarrying, craftItem, fightEnemies, build, harvestMarked, harvest, patrol]);
const NIGHT_WATCH_ONLY = new Set([leaveColony, playerControlled, raidOrders, restWhileRaid, panic, prepareSelectedNightOrder, followCommand, shelterFromEnemy,
  strikeBack, escortSettler, followMaster, returnNightTorch, sleepAtNight, fetchNightTorch, deliverMaterials, deliverCarrying,
  carryCaptive, restockQuiver, guardTower, holdPost, fightEnemies, breakOutOfSealedBase, clearEnemyTents, build, cook, patrol]);

// (#322) A settler at its everyday work (gathering, hauling, building, strolling) in a calm colony goes on with it
// for a few ticks without being offered everything above it again: it looks at the whole list only every
// RECHECK_TICKS (its turn is spread by its id, so a colony isn't all asked in one tick). What came before it in the
// list said no a moment ago; with the tick's cost grown with each of the settlers x each of the sixty behaviours,
// that was most of a big colony's step. Not while there are enemies about, or in anything but Endless, nor for one
// the player moves.
const RECHECK_TICKS = 4;
const CALM_WORK = new Set([harvestMarked, harvest, pickApples, build, haulPilesFirst, haulPiles, haulCorpses, deliverCarrying, deliverMaterials,
  deliverWhenNothingToDo, emptyFishTrap, collectWorms, fish, tendFarmZones, waterCrops, farmerGathersGrass, collectBones, escortGatherers, patrol]);

// A settler's turn to be offered the whole list. (Ids are not always whole numbers — a hired settler's or a
// raised zombie's is Date.now() + rand(), and `% 4` of a fraction is never 0: it never looked at the list
// again, and so never took its load home, gathering on forever.)
const isRecheckTurn = s => (game.pathTick + (typeof s.id === 'number' ? Math.floor(s.id) : 0)) % RECHECK_TICKS === 0;

// As many gathered loads as it can carry: the list is offered again at once, so it goes home with them
const handsFull = s => !!s.carrying && s.carrying.loads !== undefined && !hasRoomToCarry(s);

function medicKeepsBack(s, tick) {
  return s.role === 'worker' && s.tool === 'medbag' && playerMedicKeepsBack(s, tick.dt);
}

function took(s, behaviour) {
  if (s.raftTrip && s.raftTrip.stage === 'working') {
    if (!s.raftTrip.behaviour) s.raftTrip.behaviour = behaviour;
    else if (s.raftTrip.behaviour !== behaviour && !s.isPossessed) returnRaftToDock(s);
  }
  s.lastBehaviour = behaviour;
  s.isIdle = behaviour === patrol;
  if (!s.isIdle) { s.idle = null; s.swaying = false; }
  // what it's doing, for the selected settler's info (a pastime: its own text)
  s.activity = s.isIdle && s.idle && IDLE_ACTIVITIES[s.idle.act]
    ? IDLE_ACTIVITIES[s.idle.act]
    : behaviour === followSelectedResource ? 'followCommand' : behaviour.name;
}

function tauntVisibleEnemy(s) {
  if (game.pathTick % 15 !== 0) return;
  const sight = GAME_CONFIG.fog.settlerTiles * TILE_SIZE;
  const visible = game.enemies.filter(enemy => enemy.hp > 0 && (!hasFog() || isVisible(enemy.x, enemy.y)) &&
    !(game.wavePreparation && enemy.prepWave === game.wavePreparation.wave) &&
    Math.hypot(enemy.x - s.x, enemy.y - s.y) <= sight);
  for (const enemy of visible) {
    if (tauntOnSight(s, enemy)) break;
  }
}

// Every settler's tick: the first behaviour of SETTLER_BEHAVIOURS that takes it
export function tickSettlers(dt) {
  const settlerTick = createSettlerTick(dt);
  updateMarkedResourceAccess(settlerTick);
  assignTowerArchers();
  const calmColony = game.gameMode === 'endless' && !settlerTick.isWaveActive;

  // One ordered to work at night does actions at half pace; movement keeps its normal speed (#279).
  let drowsyTick = null;
  const isCombatPet = s => petKindOf(s) === 'dog' || petKindOf(s) === 'beast';
  const settlers = game.gameMode === 'endless'
    ? game.settlers.filter(s => !isCombatPet(s)).concat(game.settlers.filter(isCombatPet))
    : game.settlers;
  // (the performance monitor, when it's on: each settler's time under what it ended up doing)
  settlers.forEach(s => { tickSettler(s); if (perf.on) perfMark(`s:${s.activity || 'nothing'}`); });
  function tickSettler(s) {
    if (s.drowning) { s.isIdle = false; s.activity = 'drowning'; return; }
    prepareSettler(s, dt);
    if (!s.leaving && s.hp > 0) tauntVisibleEnemy(s);
    if (isStunned(s)) { s.isIdle = false; s.swaying = false; s.activity = 'stunned'; return; }
    if (s.raftTrip && !(s.isPossessed && s.onRaft && s.order?.kind === 'walk') &&
        tickRaftTrip(s, dt, moveEntityTowardsFoot)) {
      s.isIdle = false;
      s.activity = 'raft';
      return;
    }
    const tick = s.drowsy
      ? (drowsyTick = drowsyTick || { ...settlerTick, dt: dt * GAME_CONFIG.daytime.drowsyPace })
      : settlerTick;
    if (game.plagueMode && s.plagueHero) { tickPlagueHero(s, tick); return; }
    s.wasIdle = s.isIdle; // (cleanDung: only one that had nothing to do)
    if (isPet(s)) {
      if (s.targetEquipment) s.targetEquipment = null;
      // (#326) let go, or sent somewhere by the player (with no soldier about too): that first, as a settler does
      if (!s.isPossessed && (leaveColony(s, tick) || followCommand(s, tick))) { s.activity = s.leaving ? 'leaveColony' : 'followCommand'; return; }
      if (raidOrders(s, tick)) { took(s, raidOrders); return; }
      if ((petKindOf(s) === 'dog' || petKindOf(s) === 'beast') && panic(s, tick)) { took(s, panic); return; }
      tickPet(s, tick); return; // (its own ways, #314)
    }
    const last = s.lastBehaviour;
    // (a captain or a foreman counts its own seconds to its next order inside the behaviours above: always offered the list)
    if (last && calmColony && !isNight() && !s.drowsy && !s.isPossessed && !s.targetEquipment && !s.order && s.orderIn === undefined && s.armIn === undefined &&
      CALM_WORK.has(last) && !handsFull(s) && !isRecheckTurn(s)) {
      s.isIdle = false;
      if (last !== harvestMarked && harvestMarked(s, tick)) { took(s, harvestMarked); return; }
      if (last(s, tick)) { took(s, last); return; }
    }
    s.isIdle = false;
    const onNightWatch = onWatch(s);
    for (const behaviour of SETTLER_BEHAVIOURS) {
      if (s.drowsy && !NIGHT_ORDER_ONLY.has(behaviour)) continue;
      if (onNightWatch && !NIGHT_WATCH_ONLY.has(behaviour)) continue;
      if (s.nightResting) {
        const blueprint = s.carrying?.forBlueprint;
        if (blueprint?.nightOrderBlocked || (behaviour !== deliverCarrying && behaviour !== deliverMaterials &&
            !(blueprint && behaviour === fetchNightTorch))) continue;
      }
      if (behaviour(s, tick)) { took(s, behaviour); return; }
    }
    if (s.raftTrip && s.raftTrip.stage === 'working' && !s.isPossessed) returnRaftToDock(s);
    s.lastBehaviour = null;
  }
  if (game.settlers.some(s => s.leftColony)) game.settlers = game.settlers.filter(s => !s.leftColony); // (#314: let go, gone)
}

// (#404) the hero walks where the player taps (no stick or keys)
function tickPlagueHero(hero, tick) {
  const plague = game.plague;
  hero.plagueGraveWorkActive = false;
  if (hero.plagueGraveTarget && (!plague || plague.energy >= plague.maxEnergy)) {
    hero.plagueGraveTarget = null;
    hero.plagueMoveTarget = null;
    hero.graveTarget = null;
    hero.graveTimer = 0;
    hero.raising = undefined;
  }
  if (hero.plagueGraveTarget && !game.buildings.includes(hero.plagueGraveTarget)) {
    hero.plagueGraveTarget = null;
    hero.plagueMoveTarget = null;
    hero.graveTarget = null;
    hero.graveTimer = 0;
    hero.raising = null;
  }
  const target = hero.plagueMoveTarget;
  const stoppingDistance = hero.plagueGraveTarget ? 32 : 18;
  if (target && Math.hypot(target.x - hero.x, target.y - hero.y) > stoppingDistance) {
    hero.raising = null;
    moveEntityTowards(hero, target.x, target.y, hero.speed * (game.plague?.speedFactor || 1), false, tick.dt, true);
    hero.isIdle = false;
    hero.activity = 'plagueMove';
    return;
  }
  hero.plagueMoveTarget = null;
  hero.moveVx = 0;
  hero.moveVy = 0;
  hero.path = null;
  hero.pathTarget = null;
  hero.isIdle = false; // (#404: standing, it neither sways nor shows the idle "zZ")
  hero.activity = 'plagueIdle';
  hero.swaying = false;
  if (healPlagueSquad(hero, tick.dt)) return;
  if (plague && hero.plagueGraveTarget && plague.energy < plague.maxEnergy && workGrave(hero, tick, {
    nearbyOnly: true,
    ignoreRest: true,
    targetGrave: hero.plagueGraveTarget,
    onHarvest: () => {}
  })) {
    hero.plagueGraveWorkActive = true;
    hero.activity = 'necromancy';
  }
}

function healPlagueSquad(hero, dt) {
  const plague = game.plague;
  if (!plague) return false;
  const radius = plague.healRange;
  const patients = game.settlers
    .filter(unit => (unit.plagueHero || unit.plagueUnit) && unit.hp > 0 && unit.hp < unit.maxHp &&
      Math.hypot(unit.x - hero.x, unit.y - hero.y) <= radius)
    .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp || Math.hypot(a.x - hero.x, a.y - hero.y) - Math.hypot(b.x - hero.x, b.y - hero.y))
    .slice(0, plague.healTargets);
  if (!patients.length) {
    hero.raising = null;
    return false;
  }
  hero.working = 0.1;
  hero.workKind = 'plagueHeal';
  const beamTarget = patients[0];
  hero.raising = { x: beamTarget.x, y: beamTarget.y, until: game.pathTick + 2 };
  for (const patient of patients) {
    patient.hp = Math.min(patient.maxHp, patient.hp + plague.healStrength * dt);
    patient.treatedAt = game.pathTick;
  }
  return true;
}
