// (#314) Pets: each faction's own unit for hire (GAME_CONFIG.pets): the humans' dog, the demons' hellhound
// (a beast), the undead's ghost. They live in game.settlers like the rest, but on their own ways (tickPet):
// - a dog / a beast: keeps by the nearest soldier (the hall, with none), goes for an enemy near it, gets
//   hungry and is fed by a settler (feedPet), fed a few times goes off to relieve itself (petRelieve), sleeps
//   now and then with no enemy about, or by its shelter to heal when hurt; a dog or beast flushes its keeper's
//   hunted boar, a dog also flushes nearby hidden boars, and a beast eats a corpse by itself;
// - a ghost: hovers by a grave, goes with a necromancer to a fight, flies into an enemy (it panics), and is
//   gone a while, back by a grave. It can't be hurt.
// Possessed, they move by hand and take their own orders (a bite, a corpse, a dive).

import { GAME_CONFIG, getDefinition } from '../../../content/configs/index.js';
import { TILE_SIZE, game, getGridPos, onceThisTick, rand, townHall } from '../../../engine/world/index.js';
import { getReachSteps, getSettlerReach, isTileBlockedForSettler, moveEntityTowards } from '../../../engine/movement/index.js';
import { deselectSettler, faceTowards, getRecentAttacker, petKindOf, playerControlled, waveDue } from '../settlers/index.js';
import { fetchFromStorage, isFoodKind, returnFood, stockLeft, takeFood } from '../storage/index.js';
import { getPlayerFaction } from '../../factions/index.js';
import { getWeaponStats } from '../equipment/index.js';
import { baseRadiusToward, breakEnemyBuildingOnPath, hasMeleeReach, performAttack } from '../../conflict/combat/index.js';
import { ghostScare, isStunned } from '../../conflict/morale/index.js';
import { makeBoarFlee } from '../../economy/hunting/index.js';
import { isTileOccupied } from '../../economy/building/index.js';
import { playSound } from '../../../app/index.js';
import { t } from '../../../engine/platform/index.js';

const config = () => GAME_CONFIG.pets;

// What a settler brings a pet: the first of `foods` there is some of (ready food lies in the mix, see stockLeft)
const petFood = () => config().foods.find(id => stockLeft(id) >= 1 && (!GAME_CONFIG.foodKinds[id] || isFoodKind(id)));

export const isPetHungry = pet => (pet.petHunger || 0) >= 1;

// (#306) The pets someone has gone to feed this tick: gathered again for every settler that got here
const fedOnce = onceThisTick();
const claimedPets = () => fedOnce(() => new Set(game.settlers.filter(o => o.feeding).map(o => o.feeding)));

// Enemies about: those alive within r of (x, y)
const foesNear = (x, y, r) => game.enemies.filter(en => en.hp > 0 && !en.crumbled && !(en.ancientStoneGolem && !en.golemActive) && // (not a ruin's golem asleep)
  !en.prepWave && (!en.campGuard || (game.raidActive && en.campId === game.raidCampId)) &&
  Math.hypot(en.x - x, en.y - y) <= r);
const nearest = (list, o) => list.reduce((best, x) => (!best || Math.hypot(x.x - o.x, x.y - o.y) < Math.hypot(best.x - o.x, best.y - o.y) ? x : best), null);

function flushBoar(s, boar, speed, dt) {
  if (Math.hypot(boar.x - s.x, boar.y - s.y) > 26) {
    moveEntityTowards(s, boar.x, boar.y, speed, false, dt);
    return 'petFlush';
  }
  Object.assign(boar, { hidden: false, hideTarget: null, hideTimer: 0 });
  delete boar.petHideAnnounced;
  makeBoarFlee(boar, s.x, s.y, false);
  playSound('bark', s);
  s.flushAfter = game.pathTick + config().flushSeconds * 60;
  return 'petFlush';
}

// Straight there, through anything (a ghost)
function fly(s, x, y, speed) {
  const d = Math.hypot(x - s.x, y - s.y), step = speed * GAME_CONFIG.movementScale;
  if (d < 0.5) return true;
  faceTowards(s, x, y);
  if (d <= step) { s.x = x; s.y = y; return true; }
  s.x += (x - s.x) / d * step; s.y += (y - s.y) / d * step;
  return false;
}

// One tick of a pet; sets what it's doing (s.activity)
export function tickPet(s, tick) {
  const kind = petKindOf(s);
  s.isIdle = false;
  if (kind !== 'ghost') {
    if (game.gameMode === 'menu' && game.menuScene === 'hunt') {
      // The menu hunt has no food stock or worker to feed its showcase pet.
      s.petHunger = 0;
      s.petHungry = false;
    } else {
      s.petHunger = (s.petHunger || 0) + tick.dt / config().hungerSeconds * (s.petSleep > 0 ? 0.5 : 1);
      s.petHungry = isPetHungry(s);
    }
  }
  if (s.isPossessed) { s.petSleep = 0; playerControlled(s, tick); s.activity = 'playerControlled'; return; }
  if (kind === 'ghost') { s.activity = tickGhost(s, tick); return; }
  s.activity = tickBeast(s, tick, kind);
}

// ---- A dog, a beast

function tickBeast(s, tick, kind) {
  const c = config(), speed = s.speed * (s.petHungry ? c.hungryPace : 1);
  const linkedKeeper = s.raftCompanionId == null ? null
    : game.settlers.find(o => o.id === s.raftCompanionId && !o.leaving && o.hp > 0);
  const keeper = linkedKeeper || nearest(game.settlers.filter(o => (o.role === 'soldier' || o.role === 'archer') && !o.leaving && o.hp > 0), s);
  const nearbyKeeper = linkedKeeper || (keeper && Math.hypot(keeper.x - s.x, keeper.y - s.y) < 20 * TILE_SIZE ? keeper : null);
  s.petKeeperId = game.gameMode === 'endless' && nearbyKeeper ? nearbyKeeper.id : null;
  const hunted = nearbyKeeper && nearbyKeeper.huntingBoar;
  const tracked = hunted && game.boars.includes(hunted) && !hunted.isCarcass && (hunted.hidden || hunted.hideTarget)
    ? hunted
    : null;
  if (tracked?.hidden && !tracked.petHideAnnounced) {
    tracked.petHideAnnounced = true;
    const grass = tracked.hideTarget || { x: tracked.x, y: tracked.y };
    nearbyKeeper.petFlushTarget = { x: grass.x, y: grass.y, until: game.pathTick + 120 };
    tracked.petFlushAt = game.pathTick + 90;
    delete tracked.petSpeakAt;
    delete tracked.petSpeakText;
    delete tracked.petSpeechDone;
    const key = kind === 'beast' ? 'voice.pet.beast.flush' : 'voice.pet.dog.flush';
    const phrases = t(key).split('|').filter(Boolean);
    if (phrases.length) {
      tracked.petSpeakAt = game.pathTick + 60;
      tracked.petSpeakText = phrases[Math.floor(rand() * phrases.length)];
    }
  }
  if (s.raftCompanionId != null) {
    const trip = linkedKeeper?.raftTrip;
    if (trip && (trip.stage !== 'working' || linkedKeeper.onRaft)) return trip.stage === 'approach' ? 'petRaftWait' : 'petRaftRide';
    s.onRaft = false;
    delete s.raftCompanionId;
    s.path = null;
  }
  // (#326) in a battle the hall's out of the way in a corner: by the nearest of its side instead (it ran there)
  const own = game.gameMode === 'battle' ? nearest(game.settlers.filter(o => o !== s && !petKindOf(o) && o.hp > 0), s) : null;
  const anchor = nearbyKeeper || own || (game.gameMode === 'battle' ? s : townHall);
  const guard = c.guardTiles * TILE_SIZE;
  const nearbyFoes = [...foesNear(s.x, s.y, guard), ...(anchor !== townHall ? foesNear(anchor.x, anchor.y, guard) : [])];
  const keeperTargets = nearbyKeeper && [
    nearbyKeeper.fightTarget, nearbyKeeper.postTarget, nearbyKeeper.captainTarget,
    getRecentAttacker(nearbyKeeper), getRecentAttacker(s)
  ];
  const foe = nearbyKeeper && !nearbyKeeper.isPossessed && game.gameMode === 'endless'
    ? nearest(nearbyFoes.filter(enemy => keeperTargets.includes(enemy)), s)
    : keeper
      ? nearest(nearbyFoes, s)
    : nearest(foesNear(s.x, s.y, Infinity), s);
  if (s.petHealing && (foe || tick.isWaveActive || tracked)) {
    s.petHealing = false; s.petHealHome = null; s.petHealSpot = null; s.petSleep = 0;
  }
  if (!tracked && !foe && kind === 'beast' && s.petHungry && getPlayerFaction().id === 'demons') {
    const corpse = nearest(game.corpses.filter(co => Math.hypot(co.x - s.x, co.y - s.y) < 12 * TILE_SIZE && !co.raising), s);
    if (corpse) {
      s.petHealing = false; s.petHealHome = null; s.petHealSpot = null; s.petSleep = 0;
      if (devour(s, corpse, tick)) return 'petDevour';
    }
  }
  if (!tracked && s.hp < s.maxHp && !foe && !tick.isWaveActive) {
    const recovery = sleepToHeal(s, tick, kind);
    if (recovery) return recovery;
  }
  // asleep: till an enemy comes near or a wave's on
  if (s.petSleep > 0) {
    if (foe || tracked || tick.isWaveActive || (nearbyKeeper && !s.petHealing)) s.petSleep = 0;
    else { s.petSleep -= tick.dt; return 'petSleep'; }
  }
  // an enemy near: at it, and bite
  if (foe) {
    const bite = getWeaponStats(s, 'combat');
    if (breakEnemyBuildingOnPath(s)) return 'petFight';
    if (Math.hypot(foe.x - s.x, foe.y - s.y) > bite.approach + foe.radius || !hasMeleeReach(s, foe)) moveEntityTowards(s, foe.x, foe.y, speed, false, tick.dt);
    else performAttack(s, foe.x, foe.y, false, foe);
    return 'petFight';
  }
  if (tracked) {
    if (tracked.petSpeakAt && game.pathTick >= tracked.petSpeakAt && !tracked.petSpeechDone) {
      tracked.petSpeechDone = true;
      const keeper = nearbyKeeper;
      if (keeper && tracked.petSpeakText) {
        keeper.say = { text: tracked.petSpeakText, until: game.pathTick + 150 };
      }
    }
    const waitingForKeeperPhrase = !tracked.hidden || (tracked.petSpeakAt && !tracked.petSpeechDone);
    if (!waitingForKeeperPhrase) {
      if (tracked.petFlushAt && game.pathTick >= tracked.petFlushAt) {
        return flushBoar(s, tracked, speed, tick.dt);
      }
      return 'petFlush';
    }
  }
  // A pet flushes the boar its keeper is hunting before any nearer hidden boar.
  const keeperAlreadyHuntingVisibleBoar = nearbyKeeper?.huntingBoar &&
    !nearbyKeeper.huntingBoar.hidden && !nearbyKeeper.huntingBoar.hideTarget;
  if (!tracked && !keeperAlreadyHuntingVisibleBoar && !s.petHungry && game.pathTick >= (s.flushAfter || 0)) {
    const hidden = kind === 'dog'
      ? nearest(game.boars.filter(b => !b.isCarcass && (b.hidden || b.hideTarget) && Math.hypot(b.x - s.x, b.y - s.y) < c.flushTiles * TILE_SIZE), s)
      : null;
    if (hidden) return flushBoar(s, hidden, speed, tick.dt);
  }
  // fed a few times: off away from the buildings, and a pile there
  if (petRelieve(s, tick)) return 'petRelieve';
  // by its keeper (a place of its own round it)
  const a = (s.id * 2.399) % (Math.PI * 2), r = anchor === townHall ? townHall.radius + 26 : c.followTiles * TILE_SIZE;
  const spot = { x: anchor.x + Math.cos(a) * r, y: anchor.y + Math.sin(a) * r };
  // (#326) off once it's fallen a way behind, and on till it's right there: it walked a step and stopped, a step
  // and stopped, after one walking on
  const off = Math.hypot(spot.x - s.x, spot.y - s.y);
  if (off > 44 || (s.petFollowing && off > 10)) {
    s.petFollowing = true;
    moveEntityTowards(s, spot.x, spot.y, off > 90 ? speed : Math.min(speed, (anchor.speed || speed) * 1.05), false, tick.dt, true);
    return 'petFollow';
  }
  s.petFollowing = false;
  // nothing about: now and then a sleep
  if (s.hp >= s.maxHp && !nearbyKeeper && !tick.isWaveActive && rand() < c.sleepChance * tick.dt) {
    s.petSleep = c.sleepSeconds[0] + rand() * (c.sleepSeconds[1] - c.sleepSeconds[0]);
  }
  s.isIdle = true;
  return 'petRest';
}

const SLEEP_NEIGHBOURS = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];

function insideBase(x, y) {
  const dx = x - townHall.x, dy = y - townHall.y;
  return Math.hypot(dx, dy) <= baseRadiusToward(Math.atan2(dy, dx));
}

function petSleepAssignment(s, kind) {
  const reach = getSettlerReach(s);
  const occupied = (gx, gy) => game.settlers.some(o => {
    if (o === s) return false;
    const spot = o.petHealSpot || o.sleepSpot;
    if (!spot) return false;
    const tile = getGridPos(spot.x, spot.y);
    return tile.gx === gx && tile.gy === gy;
  });
  const usable = (gx, gy) => {
    const spot = { x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 };
    if (!insideBase(spot.x, spot.y) || isTileBlockedForSettler(gx, gy) ||
      getReachSteps(reach, gx, gy) === -1 || occupied(gx, gy)) return null;
    return spot;
  };
  const homeType = kind === 'dog' ? 'tent' : 'demon_den';
  /** @type {(import('../../../engine/world/types.js').Building | import('../../../engine/world/types.js').TownHall)[]} */
  const homes = game.buildings.filter(b => b.side !== 'red' && b.type === homeType && insideBase(b.x, b.y))
    .sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y));
  homes.push(townHall);

  if (s.petHealHome && s.petHealSpot && (s.petHealHome === townHall || game.buildings.includes(s.petHealHome))) {
    const tile = getGridPos(s.petHealSpot.x, s.petHealSpot.y);
    if (homes.includes(s.petHealHome) && usable(tile.gx, tile.gy)) return { home: s.petHealHome, spot: s.petHealSpot };
  }

  for (const home of homes) {
    const grid = getGridPos(home.x, home.y);
    let best = null, bestSteps = Infinity;
    for (const [dx, dy] of SLEEP_NEIGHBOURS) {
      const gx = grid.gx + dx, gy = grid.gy + dy, spot = usable(gx, gy);
      if (!spot) continue;
      const steps = getReachSteps(reach, gx, gy);
      if (steps < bestSteps) { best = spot; bestSteps = steps; }
    }
    if (best) return { home, spot: best };
  }
  return null;
}

function sleepToHeal(s, tick, kind) {
  const assignment = petSleepAssignment(s, kind);
  if (!assignment) {
    s.petHealing = false; s.petHealHome = null; s.petHealSpot = null; s.petSleep = 0;
    return false;
  }
  s.petHealing = true;
  s.petHealHome = assignment.home;
  s.petHealSpot = assignment.spot;
  if (Math.hypot(assignment.spot.x - s.x, assignment.spot.y - s.y) > 12) {
    s.petSleep = 0;
    moveEntityTowards(s, assignment.spot.x, assignment.spot.y, s.speed, false, tick.dt);
    return 'petHeal';
  }
  if (s.petSleep <= 0) s.petSleep = config().sleepSeconds[1];
  const shelter = 'type' in assignment.home ? getDefinition('buildings', assignment.home.type) : null;
  const healing = shelter?.healPerSecond || GAME_CONFIG.daytime.sleepHealPerSecond;
  s.hp = Math.min(s.maxHp, s.hp + healing * tick.dt);
  s.petSleep = Math.max(0, s.petSleep - tick.dt);
  if (s.hp >= s.maxHp) {
    s.petHealing = false; s.petHealHome = null; s.petHealSpot = null;
  }
  return 'petSleep';
}

// A beast at a corpse: eats it (devourSeconds), and it's gone; fed and fully healed. False once it can't
export function devour(s, corpse, tick) {
  if (getPlayerFaction().id !== 'demons' || !game.corpses.includes(corpse)) { s.devouring = 0; return false; }
  if (Math.hypot(corpse.x - s.x, corpse.y - s.y) > 16) { moveEntityTowards(s, corpse.x, corpse.y, s.speed, false, tick.dt); return true; }
  faceTowards(s, corpse.x, corpse.y);
  s.working = 0.1; s.workKind = 'devour';
  s.devouring = (s.devouring || 0) + tick.dt;
  if (s.devouring < config().devourSeconds) return true;
  s.devouring = 0;
  game.corpses.splice(game.corpses.indexOf(corpse), 1);
  s.petHunger = 0; s.petHungry = false;
  petAte(s);
  s.hp = s.maxHp;
  playSound('eat', s);
  return false;
}

// ---- Relief

// A meal in: a few and it has to go
function petAte(pet) {
  pet.petMeals = (pet.petMeals || 0) + 1;
  if (pet.petMeals >= config().relief.mealsBefore) pet.petNeedsRelief = true;
}

// A spot a walk off that's away from every building (and the hall) and free; null with none about
function petReliefSpot(s) {
  const r = config().relief, minDist = r.awayFromBuildings * TILE_SIZE;
  const away = p => Math.hypot(p.x - townHall.x, p.y - townHall.y) >= minDist + townHall.radius &&
    game.buildings.every(b => Math.hypot(p.x - b.x, p.y - b.y) >= minDist);
  for (let tries = 0; tries < 12; tries++) {
    const a = rand() * Math.PI * 2, d = (r.spotTiles[0] + rand() * (r.spotTiles[1] - r.spotTiles[0])) * TILE_SIZE;
    const p = { x: s.x + Math.cos(a) * d, y: s.y + Math.sin(a) * d };
    if (away(p) && !isTileOccupied(p.x, p.y)) return p;
  }
  return null;
}

// Fed a few times: off away from the buildings, a moment there, and a pile; true while at it
function petRelieve(s, tick) {
  if (!s.petNeedsRelief || tick.isWaveActive) return false;
  if (!s.petReliefSpot) s.petReliefSpot = petReliefSpot(s) || { x: s.x, y: s.y }; // (nowhere about: right here)
  const spot = s.petReliefSpot;
  if (Math.hypot(spot.x - s.x, spot.y - s.y) > 12) {
    s.petReliefWalk = (s.petReliefWalk || 0) + tick.dt;
    // can't get there (walled off, stuck): right where it is
    if (s.petReliefWalk > GAME_CONFIG.relief.giveUpSeconds) { s.petReliefSpot = { x: s.x, y: s.y }; s.petReliefWalk = 0; return true; }
    moveEntityTowards(s, spot.x, spot.y, s.speed, false, tick.dt);
    return true;
  }
  s.petReliefTimer = (s.petReliefTimer || 0) + tick.dt;
  if (s.petReliefTimer < config().relief.seconds) return true;
  game.dung.push({ x: s.x, y: s.y, age: 0, by: s, byLeft: false });
  Object.assign(s, { petNeedsRelief: false, petMeals: 0, petReliefSpot: null, petReliefWalk: 0, petReliefTimer: 0 });
  return false;
}

// ---- A ghost

// The graves it's kept by (the graveyard itself, with none; in a battle, where it was placed: no town hall)
const ghostHomes = (s) => {
  const graves = game.buildings.filter(b => b.type === 'grave' && b.side !== 'red');
  if (graves.length) return graves;
  return s && s.battleEntry ? [s.battleEntry] : [townHall];
};

function tickGhost(s, tick) {
  const g = config().ghost;
  // gone: back by a grave after a while
  if (s.ghostGone > 0) {
    s.ghostGone -= tick.dt;
    if (s.ghostGone <= 0) {
      const homes = ghostHomes(s), home = homes[Math.floor(rand() * homes.length)];
      s.x = home.x + (rand() - 0.5) * 30; s.y = home.y - 10 + (rand() - 0.5) * 20; s.ghostGone = 0;
    }
    return 'ghostGone';
  }
  // with a necromancer going to a fight (an enemy near it, or a wave on): at most `carry` to one
  const necros = game.settlers.filter(o => o.tool === 'necro_staff' && o.hp > 0 && !o.leaving);
  const fighting = n => (game.gameMode === 'menu' && game.menuScene === 'graveyard') ||
    tick.isWaveActive || foesNear(n.x, n.y, 12 * TILE_SIZE).length > 0;
  if (s.escort && (!necros.includes(s.escort) || !fighting(s.escort))) s.escort = null;
  if (!s.escort) {
    const taken = n => game.settlers.filter(o => o !== s && o.escort === n).length;
    s.escort = nearest(necros.filter(n => fighting(n) && taken(n) < g.carry), s);
  }
  // an enemy near it (or its necromancer): into it
  const reach = g.diveTiles * TILE_SIZE;
  const foe = nearest([...foesNear(s.x, s.y, reach), ...(s.escort ? foesNear(s.escort.x, s.escort.y, reach) : [])]
    .filter(en => !en.ancientStoneGolem && !en.panic && !en.ghostly && !isStunned(en)), s);
  if (foe) {
    if (fly(s, foe.x, foe.y, g.diveSpeed) || Math.hypot(foe.x - s.x, foe.y - s.y) < foe.radius + s.radius + 4) haunt(s, foe);
    return 'ghostDive';
  }
  // hovering round its necromancer, or its grave
  const homes = ghostHomes(s), home = s.escort || homes[Math.floor(Math.abs(s.id)) % homes.length];
  const t = game.pathTick / 60 + s.id;
  fly(s, home.x + Math.cos(t * 0.8) * 26, home.y - 12 + Math.sin(t * 1.1) * 14, s.speed * 0.6);
  s.isIdle = !s.escort;
  return s.escort ? 'ghostEscort' : 'ghostHover';
}

// Into an enemy: it panics at once; the ghost is gone a while
export function haunt(s, foe) {
  if (foe.ancientStoneGolem) return;
  foe.ghostPanicFrom = { x: s.x, y: s.y };
  ghostScare(foe, 'enemy'); // (#326: a big one at the second ghost)
  s.ghostGone = config().ghost.backSeconds;
  s.escort = null;
  s.isPossessed = false;
  if (game.selectedSettler === s || game.selectedGroup.includes(s)) deselectSettler();
  playSound('ghost', foe);
}

// ---- Fed by a settler

// A worker or its fighter keeper takes a pet's food from the stock and gives it, one meal at a time.
export function feedPet(s, tick) {
  const feedsAnyPet = s.role === 'worker';
  const feedsOwnPet = s.role === 'soldier' || s.role === 'archer';
  if ((!feedsAnyPet && !feedsOwnPet) || s.isPossessed || s.leaving || tick.isWaveActive ||
      (feedsOwnPet && waveDue()) || petKindOf(s)) return false;
  const carryingFood = s.carrying && s.carrying.forPet;
  let pet = s.feeding;
  if (pet && (!game.settlers.includes(pet) || !isPetHungry(pet))) {
    if (carryingFood) { returnFood(s.carrying.type, s.carrying.amount); s.carrying = null; }
    s.feeding = null; pet = null;
  }
  if (!pet) {
    if (s.carrying) return false;
    if (!petFood()) return false;
    const fed = claimedPets();
    let nearestD = Infinity;
    for (const o of game.settlers) {
      if (!isPetHungry(o) || fed.has(o) || o.isPossessed || petKindOf(o) === 'ghost') continue;
      if (feedsOwnPet && o.petKeeperId !== s.id && o.raftCompanionId !== s.id) continue;
      const d = Math.hypot(o.x - s.x, o.y - s.y);
      if (d < nearestD) { nearestD = d; pet = o; }
    }
    if (!pet) return false;
    s.feeding = pet;
    fed.add(pet);
  }
  if (!(s.carrying && s.carrying.forPet)) {
    const food = petFood();
    if (!food) { s.feeding = null; return false; }
    fetchFromStorage(s, food, tick.dt, () => { s.carrying = { type: food, amount: takeFood(food, 1), forPet: pet }; });
    return true;
  }
  if (Math.hypot(pet.x - s.x, pet.y - s.y) > 22) { moveEntityTowards(s, pet.x, pet.y, s.speed, false, tick.dt); return true; }
  faceTowards(s, pet.x, pet.y);
  pet.petHunger = 0; pet.petHungry = false; pet.petSleep = 0;
  petAte(pet);
  s.carrying = null; s.feeding = null;
  playSound('eat', pet);
  return true;
}
