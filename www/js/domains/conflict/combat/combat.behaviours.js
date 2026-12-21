// Soldiers fight: the enemy the player marked, their post in a squad, whoever attacks, and the enemy tents

import { GAME_CONFIG, getDefinition } from '../../../content/configs/index.js';
import { TILE_SIZE, firstOf, game, getGridPos, onceThisTick, townHall, keepWhere } from '../../../engine/world/index.js';
import { getWeaponStats, hasAxeTool, hasPickaxeTool, hasToolFamily, isArrowWeapon, isRangedWeapon, usesDagger } from '../../colony/equipment/index.js';
import { findNearestStorage, isAtStorage, moveSettlerToTownHall, stock, takeStock, walkToStorage } from '../../colony/storage/index.js';
import { faceTowards, getRecentAttacker, getRetaliationTarget, says } from '../../colony/settlers/index.js';
import { canReachByRaft, collidesWithBoxList, getReachDistanceToResource, getSettlerReach, moveEntityTowards } from '../../../engine/movement/index.js';
import { NORMAL_BODIES, canReachGolemOnFoot, getBaseRadius, getDefensePlan, hasLineOfFire, hasMeleeReach, isDefenseAlert, isInsideBase, isNearBaseStructure, meleeApproachPoint, meleeStrikeDistance, performAttack, shouldUseRangedDagger } from './combat.rules.js';
import { getNecromancy } from '../../factions/undead/index.js';
import { getEnemyDef } from '../waves/index.js';
import { isNight } from '../../world/index.js';

const isCampGuardUnavailable = en => en.campGuard &&
  !(game.gameMode === 'battle' || (game.raidActive && en.campId === game.raidCampId));
const isPreparingWaveEnemy = en => !!game.wavePreparation &&
  en.fromWave && en.prepWave === game.wavePreparation.wave;
const isPrematureWaveTarget = en => isPreparingWaveEnemy(en) && !isNearBaseStructure(en);
const canWalkToEnemy = (settler, enemy) => !enemy.ancientStoneGolem || canReachGolemOnFoot(settler, enemy);
const canDefendEnemy = en => !en.ghostly &&
  (!en.ancientStoneGolem || game.gameMode === 'battle' || en.markedTarget) &&
  !isPrematureWaveTarget(en) && (game.gameMode === 'battle' || en.menuThreat || isInsideBase(en) ||
  (!game.wavePreparation && (en.fromWave || en.waveSummoned)));

function golemBlocksSettlerPath(settler, golem) {
  const target = settler.pathTarget;
  if (!target || Math.hypot(target.x - settler.x, target.y - settler.y) < 1) return false;
  const path = settler.path && settler.path.length ? [settler, ...settler.path] : [settler];
  if (path[path.length - 1].x !== target.x || path[path.length - 1].y !== target.y) path.push(target);
  const reach = (settler.visualRadius || settler.radius || 11) + (golem.visualRadius || golem.radius || 11);
  for (let i = 1; i < path.length; i++) {
    const start = path[i - 1], end = path[i];
    const dx = end.x - start.x, dy = end.y - start.y, lengthSquared = dx * dx + dy * dy;
    if (!lengthSquared) continue;
    const progress = Math.max(0, Math.min(1, ((golem.x - start.x) * dx + (golem.y - start.y) * dy) / lengthSquared));
    if (progress === 0) continue;
    const nearestX = start.x + progress * dx, nearestY = start.y + progress * dy;
    if (Math.hypot(golem.x - nearestX, golem.y - nearestY) < reach) return true;
  }
  return false;
}

// (#322) The enemies there are to fight, and which of them are inside the base: the same for every settler of a tick (they
// move after the settlers have had theirs), so found once in it, not by each of sixty fighters for each of sixty enemies
/** @returns {{ list: any[], inside: Set<any>, lists: { base: any[], wave: any[] | null } | null }} */
function threatsThisTick(tick) {
  if (!tick.threats || tick.threats.enemies !== game.enemies || tick.threats.count !== game.enemies.length) {
    const inside = new Set(game.enemies.filter(isInsideBase));
    const waveStarted = !game.wavePreparation;
    const list = game.enemies.filter(en => !en.ghostly &&
      (!en.ancientStoneGolem || game.gameMode === 'battle' || en.markedTarget) &&
      !en.menuStaged && !isCampGuardUnavailable(en) && !isPrematureWaveTarget(en) &&
      (game.gameMode === 'battle' || en.menuThreat || inside.has(en) || (waveStarted && (en.fromWave || en.waveSummoned))));
    tick.threats = { enemies: game.enemies, count: game.enemies.length, list, inside, lists: null };
  }
  return tick.threats;
}

function targetAccessFor(s, target, fromColony = false) {
  if (s.weapon === 'fist' || s.isPossessed || s.towerAssignment || s.hp <= 0) return null;
  const source = fromColony ? { ...s, x: townHall.x, y: townHall.y, path: null, pathTarget: null, raftTrip: null, onRaft: false } : s;
  if (getReachDistanceToResource(getSettlerReach(source), target) !== Infinity) return 'walk';

  const ranged = isRangedWeapon(s.weapon);
  const distance = Math.hypot(target.x - source.x, target.y - source.y);
  if (game.enemyTents.includes(target) || game.buildings.includes(target)) {
    const weapon = GAME_CONFIG.weapons[s.weapon] || GAME_CONFIG.weapons.fist;
    const stats = ranged ? weapon.dagger : getWeaponStats(s, 'combat');
    const reach = stats.tentReach + (target.outpost ? 10 : 0);
    if (distance <= reach && (!ranged || hasLineOfFire(source.x, source.y, target.x, target.y))) return 'walk';
  } else {
    const stats = getWeaponStats(s, 'combat');
    const reach = ranged ? stats.range : stats.approach + (target.radius || 10);
    if (distance <= reach && (ranged
      ? hasLineOfFire(source.x, source.y, target.x, target.y)
      : hasMeleeReach(source, target))) return 'walk';
  }
  return canReachByRaft(source, target, fromColony) ? 'raft' : null;
}

function refreshMarkedTargetAccess(target, tick) {
  const cache = tick.markedTargetAccess || (tick.markedTargetAccess = new Map());
  if (cache.has(target)) return cache.get(target);
  let access = 'blocked';
  for (const s of game.settlers) {
    if (game.enemies.includes(target) && isCampGuardUnavailable(target)) continue;
    const candidate = targetAccessFor(s, target, true);
    if (candidate === 'walk') { access = 'walk'; break; }
    if (candidate === 'raft') access = 'raft';
  }
  target.unreachableOrderBlocked = access === 'blocked';
  target.raftRequired = access === 'raft';
  cache.set(target, access);
  return access;
}

export function updateMarkedTargetAccessNow(target) {
  refreshMarkedTargetAccess(target, { markedTargetAccess: new Map() });
}

// An enemy the player pointed at, for this soldier, while fewer than markedSquad soldiers go for it
export function takeMarkedTarget(s, tick) {
  let best = null;
  for (const en of game.enemies) {
    if (en.ghostly) continue;
    if (isCampGuardUnavailable(en)) continue;
    if (!en.markedTarget || (tick.markedAssignments.get(en) || 0) >= GAME_CONFIG.defense.markedSquad) continue;
    if (refreshMarkedTargetAccess(en, tick) === 'blocked' || !targetAccessFor(s, en)) continue;
    if (!best || Math.hypot(en.x - s.x, en.y - s.y) < Math.hypot(best.x - s.x, best.y - s.y)) best = en;
  }
  if (best) tick.markedAssignments.set(best, (tick.markedAssignments.get(best) || 0) + 1);
  return best;
}

// A soldier in a squad holds its post until an enemy comes near the post, gets into the base (or next
// to a building), or hits it; then it fights that enemy (fightEnemies) and comes back afterwards
export function holdPost(s, tick) {
  if ((s.role !== 'soldier' && s.role !== 'archer') || s.isPossessed || s.towerAssignment || s.carrying || !isDefenseAlert()) return false;
  if (isArrowWeapon(s.weapon) && (!s.quiver || (s.arrows || 0) <= 0)) return false; // no arrows: no post (#232, fightEnemies)
  const place = getDefensePlan().squadOf.get(s);
  if (!place || !place.post) return false;
  if (getRecentAttacker(s)) return false;
  // an enemy the player pointed at: a few soldiers leave their posts for it
  const marked = takeMarkedTarget(s, tick);
  if (marked) { s.postTarget = marked; return false; }
  if (goForMarkedTent(s, tick)) return true; // a tent the player pointed at, too (#203)
  const engage = GAME_CONFIG.defense.engageTiles * TILE_SIZE;
  // an archer counts as near the post while it can shoot at it (#279: it stood off past the post's reach and
  // shot, the soldiers ran at it, gave up half way as too far from the post, went back, and so on)
  const reachOf = en => engage + (en.type === 'archer' ? ((getEnemyDef(en).ranged || {}).range || 0) : 0);
  if (s.postTarget && game.enemies.includes(s.postTarget) && s.postTarget.type === 'archer' &&
    Math.hypot(s.postTarget.x - place.post.x, s.postTarget.y - place.post.y) < reachOf(s.postTarget)) return false;
  let nearest = null, best = Infinity;
  for (const en of game.enemies) {
    if (isCampGuardUnavailable(en)) continue;
    if (!canDefendEnemy(en)) continue;
    if (!canWalkToEnemy(s, en)) continue;
    const d = Math.hypot(en.x - place.post.x, en.y - place.post.y);
    if (d < reachOf(en) && d < best) { best = d; nearest = en; }
  }
  // nothing near the post: the nearest enemy that got into the base, wherever that is
  if (!nearest) {
    best = Infinity;
    for (const en of game.enemies) {
      if (isCampGuardUnavailable(en)) continue;
      if (!canDefendEnemy(en)) continue;
      if (!canWalkToEnemy(s, en)) continue;
      const d = Math.hypot(en.x - place.post.x, en.y - place.post.y);
      if (d < best && isInsideBase(en)) { best = d; nearest = en; }
    }
  }
  if (!nearest && !game.wavePreparation) {
    const remainingWaveEnemies = game.enemies.filter(en =>
      en.hp > 0 && !en.menuStaged && !isCampGuardUnavailable(en) &&
      canDefendEnemy(en) && (en.fromWave || en.waveSummoned)
    );
    if (remainingWaveEnemies.length === 1 && !remainingWaveEnemies[0].markedTarget &&
        getReachDistanceToResource(getSettlerReach(s), remainingWaveEnemies[0]) !== Infinity) {
      nearest = remainingWaveEnemies[0];
    }
  }
  if (nearest) { s.postTarget = nearest; return false; }
  s.postTarget = null;
  // squad members stand around the post
  const angle = place.slot * 2.1;
  const spot = { x: place.post.x + Math.cos(angle) * 14 * Math.min(1, place.slot), y: place.post.y + Math.sin(angle) * 14 * Math.min(1, place.slot) };
  if (Math.hypot(spot.x - s.x, spot.y - s.y) > 8) moveEntityTowards(s, spot.x, spot.y, s.speed, false, tick.dt);
  s.patrolTarget = null;
  return true;
}

// Hit right now (#208): whatever it was about (carrying, building, on its way to a job), it turns on whoever
// hit it in the last second and a half. Tower guards keep shooting from up there; an archer with no arrows
// can't; the possessed are the player's
export function strikeBack(s, tick) {
  // The menu demon picks its nearest foe in fightEnemies; don't divert it to whoever last hit it.
  if (s.isPossessed || s.towerAssignment ||
      (game.gameMode === 'menu' && game.menuScene === 'demon' && s.type === 'demon') ||
      (game.gameMode === 'menu' && !game.enemies.length)) return false;
  if (s.plagueUnit && game.settlers.some(master => master.id === s.masterId && master.plagueMoveTarget)) return false;
  const recentAttacker = getRetaliationTarget(s);
  if (recentAttacker?.ancientStoneGolem && recentAttacker.golemActive &&
      game.gameMode !== 'battle' && !recentAttacker.markedTarget && !golemBlocksSettlerPath(s, recentAttacker)) return false;
  const canRetaliateAgainst = enemy => enemy === recentAttacker || canDefendEnemy(enemy) ||
    (enemy.ancientStoneGolem && enemy.golemActive);
  const attacker = recentAttacker && !isCampGuardUnavailable(recentAttacker) && canRetaliateAgainst(recentAttacker)
    ? recentAttacker : getPetAttackTarget(s);
  if (attacker && isCampGuardUnavailable(attacker)) return false;
  if (attacker && !canRetaliateAgainst(attacker)) return false;
  if (!attacker || (attacker === recentAttacker && game.pathTick - (s.lastAttackedTick || 0) > 90)) return false;
  if (attacker === s.catchTarget || (attacker.toCatch && attacker.toCatch !== s.id)) return false; // (one being caught for a cage, #250)
  if (isArrowWeapon(s.weapon) && (!s.quiver || (s.arrows || 0) <= 0)) return false;
  let target = attacker;
  const attackerDistance = Math.hypot(attacker.x - s.x, attacker.y - s.y);
  let nearestDistance = Infinity;
  for (const enemy of threatsThisTick(tick).list) {
    if (enemy === attacker || (enemy.toCatch && enemy.toCatch !== s.id)) continue;
    const distance = Math.hypot(enemy.x - s.x, enemy.y - s.y);
    if (distance < nearestDistance) { nearestDistance = distance; target = enemy; }
  }
  // (another only if it's a tile nearer: two shooting from about as far, it keeps to the one it's after)
  if (target !== attacker && (nearestDistance >= attackerDistance - TILE_SIZE ||
      (!isRangedWeapon(s.weapon) && meleeFull(target, tick)))) target = attacker;
  if (s.fightTarget !== target && game.gameMode === 'battle') {
    s.moveVx = 0;
    s.moveVy = 0;
  }
  s.fightTarget = target;
  return engageEnemy(s, tick, target, target === attacker ? attacker : null, tick.dt);
}

// Fight enemies: strike back at an attacker first, otherwise the enemy closest to the town hall.
// Archers restock arrows from towers or the town hall; unarmed settlers shelter at the town hall
// while there are defenders, unless they're being attacked themselves.
export function fightEnemies(s, tick) {
  const dt = tick.dt;
  if (game.gameMode === 'menu' && game.menuScene === 'demon' && s.type === 'demon') {
    const target = game.enemies.filter(enemy => enemy.hp > 0 && !enemy.menuStaged)
      .sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y))[0];
    if (target) {
      s.patrolTarget = null;
      s.fightTarget = target;
      return engageEnemy(s, tick, target, target, dt);
    }
  }
  const choice = chooseSettlerTarget(s, tick);
  if (!choice) return false; // on the way to the enemy tents, with nothing in the way
  const { targetEnemy, attacker } = choice;
  if (targetEnemy && s.huntingBoar) s.huntingBoar = null;
  if (isArrowWeapon(s.weapon) && s.quiver && restockArrows(s, dt)) return true;
  // an archer with nothing to shoot keeps out of the fight at the town hall while there's an enemy about
  // (#232: it went out to its post empty); with none, it gets on with its other work
  // (#326) unless an enemy comes close: then it draws its dagger and stabs at it
  const dagger = (GAME_CONFIG.weapons[s.weapon] || {}).dagger;
  const close = targetEnemy && usesDagger(s) && dagger && Math.hypot(targetEnemy.x - s.x, targetEnemy.y - s.y) < dagger.closeTiles * TILE_SIZE;
  if (isArrowWeapon(s.weapon) && (!s.quiver || (s.arrows || 0) <= 0) && targetEnemy && !close) {
    s.patrolTarget = null;
    if (Math.hypot(townHall.x - s.x, townHall.y - s.y) > townHall.radius + 20) moveSettlerToTownHall(s, s.speed, dt);
    return true;
  }
  // (#279) the menu's fight: the squad keeps by the warehouse, guarding it, and lets those further off come
  if (game.gameMode === 'menu' && game.menuScene !== 'demon' && !targetEnemy && game.enemies.length) {
    s.patrolTarget = null;
    if (Math.hypot(townHall.x - s.x, townHall.y - s.y) > MENU_GUARD * 0.5) moveSettlerToTownHall(s, s.speed, dt);
    return true;
  }
  return engageEnemy(s, tick, targetEnemy, attacker, dt);
}

export function shelterFromEnemy(s, tick) {
  const enemy = s.shelteringFromEnemy;
  if (!enemy) return false;
  if (!game.enemies.includes(enemy) || !canDefendEnemy(enemy) || !canShelterFrom(s, tick, enemy, null)) {
    s.shelteringFromEnemy = null;
    return false;
  }
  if (Math.hypot(townHall.x - s.x, townHall.y - s.y) > townHall.radius + 15) moveSettlerToTownHall(s, s.speed, tick.dt);
  s.patrolTarget = null;
  return true;
}

const MENU_GUARD = 4 * 30; // (how far from the menu's warehouse its squad goes for a zombie)

const KEEP_TARGET = 40; // (px: as an enemy's, chooseEnemyTarget)

function getPetAttackTarget(s) {
  const target = s.petAttackTarget;
  if (!target || game.pathTick - (s.petAttackTick || 0) > 90 || !game.enemies.includes(target) ||
      isCampGuardUnavailable(target) || !canDefendEnemy(target)) {
    s.petAttackTarget = null;
    s.petAttackTick = null;
    return null;
  }
  return target;
}

// The enemy a settler fights: the one most dangerous to the base, an enemy the player marked, the one near
// its post, or whoever is hitting it right now. On the way to the enemy tents, only what's in the way
// (null: nothing is). attacker: the one hitting it, if any.
function chooseSettlerTarget(s, tick) {
  let targetEnemy = null;
  let minBaseDist = Infinity;
  const isWaveThreat = en => en.menuThreat || (!game.wavePreparation &&
    (en.fromWave || en.waveSummoned));
  const threats = threatsThisTick(tick);
  // (#425) the same lists for every settler of the step but where one's being caught for a cage by another: worked out
  // once a step, not three new lists for every settler every step
  const candidates = keepWhere(threats.list, en => !(en.toCatch && en.toCatch !== s.id) && canWalkToEnemy(s, en));
  const shared = candidates === threats.list;
  const lists = shared ? (threats.lists || (threats.lists = { base: threats.list.filter(en => threats.inside.has(en)), wave: null })) : null;
  const baseThreats = lists ? lists.base : candidates.filter(en => threats.inside.has(en));
  const waveThreats = () => (lists ? (lists.wave || (lists.wave = candidates.filter(isWaveThreat))) : candidates.filter(isWaveThreat));
  const prioritized = game.gameMode === 'battle'
    ? candidates
    : baseThreats.length ? baseThreats : waveThreats();
  const scoreOf = en => {
    let dToTown = Math.hypot(en.x - townHall.x, en.y - townHall.y);
    let dToSettler = Math.hypot(en.x - s.x, en.y - s.y);
    // (#326) in a battle the hall's out of the way in a corner: the nearest, not the one nearest the hall
    return game.gameMode === 'battle' ? dToSettler : dToTown + (dToSettler < 180 ? 0 : dToSettler * 0.4);
  };
  prioritized.forEach(en => {
    const score = scoreOf(en);
    if (score < minBaseDist) { minBaseDist = score; targetEnemy = en; }
  });
  // (#326, 27.10, 16) the one it went for is kept unless another is KEEP_TARGET better, as an enemy keeps its own
  // (chooseEnemyTarget): going for whichever was a hair nearer each moment, it walked a zigzag as they all closed in
  // and came into the fight late
  const kept = s.fightTarget;
  if (kept && kept !== targetEnemy && prioritized.includes(kept) && kept.hp > 0 && scoreOf(kept) <= minBaseDist + KEEP_TARGET) targetEnemy = kept;
  s.fightTarget = targetEnemy;
  // enemies the player marked with the Point tool come first, for up to markedSquad of the armed (a
  // squad soldier already got its own from holdPost)...
  if (s.weapon !== 'fist' && !(s.postTarget && s.postTarget.markedTarget && game.enemies.includes(s.postTarget))) {
    const marked = takeMarkedTarget(s, tick);
    if (marked) targetEnemy = marked;
  }
  // ...but whoever is hitting this settler right now comes first of all
  const recentAttacker = getRetaliationTarget(s);
  const attacker = recentAttacker && !isCampGuardUnavailable(recentAttacker) && canDefendEnemy(recentAttacker)
    ? recentAttacker : getPetAttackTarget(s);
  // a squad soldier goes for the enemy that came near its post (see holdPost)
  if (s.postTarget && (!game.enemies.includes(s.postTarget) || isCampGuardUnavailable(s.postTarget) ||
      !canDefendEnemy(s.postTarget) || !canWalkToEnemy(s, s.postTarget))) s.postTarget = null;
  if (!attacker && s.postTarget && game.enemies.includes(s.postTarget)) targetEnemy = s.postTarget;
  // ...or the one its captain gave it (#248), unless the player marked one for it
  if (s.captainTarget && (!game.enemies.includes(s.captainTarget) || isCampGuardUnavailable(s.captainTarget) ||
      !canDefendEnemy(s.captainTarget) || !canWalkToEnemy(s, s.captainTarget))) s.captainTarget = null;
  if (!attacker && s.captainTarget && !(targetEnemy && targetEnemy.markedTarget)) targetEnemy = s.captainTarget;
  if (attacker && (!targetEnemy ||
      Math.hypot(attacker.x - s.x, attacker.y - s.y) < Math.hypot(targetEnemy.x - s.x, targetEnemy.y - s.y))) targetEnemy = attacker;
  // Keep the melee limit, but don't send units to another enemy just because others are still approaching this one.
  if (targetEnemy && !attacker && !isRangedWeapon(s.weapon) && !targetEnemy.markedTarget && meleeFull(targetEnemy, tick)) {
    // (the nearest of the others with room round it: one look through them, not a sort)
    let next = null, nextD = Infinity;
    for (const en of candidates) {
      if (en === targetEnemy || meleeFull(en, tick)) continue;
      const d = Math.hypot(en.x - s.x, en.y - s.y);
      if (d < nextD) { nextD = d; next = en; }
    }
    if (next && Math.hypot(next.x - s.x, next.y - s.y) < 300) targetEnemy = next;
  }
  // on the way to the enemy tents: only fight what's in the way, then carry on (clearEnemyTents); but an
  // enemy the player marked, or one at the base, comes first (#261: they went for the tents past both)
  const assaulting = tick.tentAssault && joinsTentAssault(s, tick);
  if (assaulting && !attacker && !(targetEnemy && (targetEnemy.markedTarget || isInsideBase(targetEnemy)))) {
    targetEnemy = prioritized.filter(isInsideBase).sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y))[0] || null;
    if (targetEnemy) return { targetEnemy, attacker };
    let nearest = TENT_ASSAULT_FIGHT_DISTANCE;
    prioritized.forEach(en => {
      const d = Math.hypot(en.x - s.x, en.y - s.y);
      if (d < nearest) { nearest = d; targetEnemy = en; }
    });
    if (!targetEnemy) return null;
  }
  if (game.gameMode === 'menu' && targetEnemy && !attacker &&
      Math.hypot(targetEnemy.x - townHall.x, targetEnemy.y - townHall.y) > MENU_GUARD) targetEnemy = null; // (#279)
  return { targetEnemy, attacker };
}

function meleeFull(en, tick) {
  const ai = GAME_CONFIG.combatAI;
  return (tick.meleeFighting.get(en) || 0) >= (en.type === 'big' ? ai.meleePerBig : ai.meleePerEnemy);
}

// An archer's arrows: from the storage it's at, or it walks to a storage when empty (#326: a platform keeps
// none). True while that keeps it busy.
function restockArrows(s, dt) {
  let currentArrows = s.arrows || 0;
  let capacity = s.quiverCapacity || 12;
  // arrows from the nearest storage, if the stock has any
  const arrowStore = stock.arrows > 0 ? findNearestStorage(s) : null;
  const atArrowStore = !!arrowStore && isAtStorage(s, arrowStore);

  if (atArrowStore && currentArrows < capacity) {
    s.arrows = currentArrows + takeStock('arrows', capacity - currentArrows);
    currentArrows = s.arrows;
  }

  if (currentArrows === 0 && arrowStore && !atArrowStore) {
    walkToStorage(s, arrowStore, dt);
    return true;
  }
  return false;
}

// Fight the enemy if it's close enough (or it's not a worker): the unarmed shelter at the town hall while
// there are defenders; the rest walk up and strike (an archer shoots from where it has a clear line).
// False when there's nothing to fight.
function enemyBreachingBuildingBetween(s, enemy) {
  const building = enemy.siegeTarget;
  if (!building || !game.buildings.includes(building) || building.hp <= 0 ||
      game.pathTick - (enemy.siegeTargetTick ?? -Infinity) > 2 ||
      (getDefinition('buildings', building.type) || {}).walkable ||
      !collidesWithBoxList(enemy.x, enemy.y, enemy.radius + 2, [building], 15)) return false;
  return lineCrossesBuilding(s.x, s.y, enemy.x, enemy.y, building);
}

function lineCrossesBuilding(startX, startY, endX, endY, building) {
  let first = 0, last = 1;
  for (const [start, delta, min, max] of [
    [startX, endX - startX, building.x - 15, building.x + 15],
    [startY, endY - startY, building.y - 15, building.y + 15]
  ]) {
    if (Math.abs(delta) < 1e-9) {
      if (start < min || start > max) return false;
      continue;
    }
    const a = (min - start) / delta, b = (max - start) / delta;
    first = Math.max(first, Math.min(a, b));
    last = Math.min(last, Math.max(a, b));
    if (first > last) return false;
  }
  return first <= 1 && last >= 0;
}

export function engageEnemy(s, tick, targetEnemy, attacker, dt) {
  const rangedWeapon = isRangedWeapon(s.weapon);
  const distToClosestEn = targetEnemy ? Math.hypot(targetEnemy.x - s.x, targetEnemy.y - s.y) : Infinity;
  const wasCloseDagger = !!s.closeDaggerActive;
  const daggerTriggered = rangedWeapon && shouldUseRangedDagger(
    s, targetEnemy, s.weapon,
    !!targetEnemy && attacker === targetEnemy && !getEnemyDef(targetEnemy).ranged &&
      game.pathTick - (s.lastAttackedTick ?? -Infinity) < 90
  );
  const closeDagger = daggerTriggered && !s.towerAssignment;
  if (closeDagger && !wasCloseDagger) {
    s.attackCooldown = 0;
    s.path = null;
    s.pathTarget = null;
    s.isBlockedPath = false;
  }
  s.closeDaggerActive = closeDagger;
  if (s.towerAssignment) s.daggerTarget = null;
  const emptyQuiverDagger = usesDagger(s); // (#326: out of arrows, a dagger: melee)
  const shoots = rangedWeapon && !emptyQuiverDagger && !closeDagger;

  // tent-summoned enemies alone don't call workers off their work, unless they come close
  // workers keep working through a wave and only react to an enemy close by
  const alarm = tick.isWaveActive && !tick.tentAssault ? GAME_CONFIG.defense.workerAlarm : 260;
  const aloneNecromancer = !!getNecromancy(s) && !game.settlers.some(o => o !== s && o.hp > 0 && o.tool !== 'necro_staff' && o.role !== 'pet');
  const aloneMedic = isAloneMedic(s);
  const canShelter = canShelterFrom(s, tick, targetEnemy, attacker);
  if (targetEnemy && (distToClosestEn < alarm || s.role !== 'worker' || aloneNecromancer || aloneMedic)) {
    // (in battle mode there's no town hall to shelter at: the unarmed fight too)
    if (canShelter) {
      s.shelteringFromEnemy = targetEnemy;
      let distToTown = Math.hypot(townHall.x - s.x, townHall.y - s.y);
      if (distToTown > townHall.radius + 15) {
        moveSettlerToTownHall(s, s.speed, dt);
      }
      s.patrolTarget = null;
      return true;
    }

    let dist = distToClosestEn;
    if (enemyBreachingBuildingBetween(s, targetEnemy)) {
      if (s.siegePathTarget !== targetEnemy.siegeTarget) {
        s.path = null;
        s.pathTarget = null;
        s.siegePathTarget = targetEnemy.siegeTarget;
      }
      moveEntityTowards(s, targetEnemy.x, targetEnemy.y, s.speed, false, dt);
      s.patrolTarget = null;
      return true;
    }
    s.siegePathTarget = null;
    // approach: how close to walk before striking (bows: shoot from under this distance)
    const rangedStats = getWeaponStats(s, 'combat');
    const stats = closeDagger && !emptyQuiverDagger
      ? { ...(GAME_CONFIG.weapons[s.weapon] || {}).dagger, multiplier: rangedStats.multiplier }
      : rangedStats;
    const approach = stats.approach;
    // bows need a clear line of fire too, or they walk closer. Melee approach is set for a normal settler
    // against a normal enemy (bodies 21 px apart): bigger bodies keep their centres further apart, so a big
    // settler or a brute counts as in reach that much sooner
    const extraBody = Math.max(0, (s.visualRadius || s.radius) + targetEnemy.radius - NORMAL_BODIES);
    // (#326, 27.10, 16) approach as far past the bodies as the weapon can strike (a sword's extra reach is 12 px).
    const pastBodies = meleeStrikeDistance(s, targetEnemy, stats.range);
    const inReach = shoots
      ? dist < approach && hasLineOfFire(s.x, s.y, targetEnemy.x, targetEnemy.y)
      : dist <= Math.max(approach + extraBody, pastBodies) && hasMeleeReach(s, targetEnemy);
    let meleeSlotTarget = null;
    if (!shoots) {
      const slot = tick.meleeOn.get(targetEnemy) || 0;
      if (!tick.meleeAngles.has(targetEnemy)) {
        tick.meleeAngles.set(targetEnemy, Math.atan2(s.y - targetEnemy.y, s.x - targetEnemy.x));
      }
      const bodyDistance = (s.visualRadius || s.radius) + targetEnemy.radius;
      const reach = Math.max(approach + extraBody, pastBodies);
      // Keep short-reach fighters clear of collision separation while staying in attack reach.
      const slotRadius = Math.max(bodyDistance + 8, reach - 4);
      meleeSlotTarget = meleeApproachPoint(
        targetEnemy, tick.meleeAngles.get(targetEnemy), slot, slotRadius, false
      );
    }
    if (inReach) {
      if (!shoots) tick.meleeFighting.set(targetEnemy, (tick.meleeFighting.get(targetEnemy) || 0) + 1);
      if (game.gameMode !== 'battle' && meleeSlotTarget && Math.hypot(meleeSlotTarget.x - s.x, meleeSlotTarget.y - s.y) > 8) {
        moveEntityTowards(s, meleeSlotTarget.x, meleeSlotTarget.y, s.speed, false, dt);
      }
      performAttack(s, targetEnemy.x, targetEnemy.y, closeDagger, targetEnemy);
    } else if (!shoots && ownBuildingBlocksBattleLine(s, targetEnemy)) {
      faceTowards(s, targetEnemy.x, targetEnemy.y);
      s.moveVx = 0;
      s.moveVy = 0;
      s.aimVx = 0;
      s.aimVy = 0;
      s.path = null;
      s.pathTarget = null;
      s.isBlockedPath = false;
      s.patrolTarget = null;
    } else if (breakWhatsInTheWay(s)) {
      // (#326) the enemy's wall or door in its way, broken through
    } else if (meleeSlotTarget) {
      // in melee each takes a side of its own round the enemy (#208)
      moveEntityTowards(s, meleeSlotTarget.x, meleeSlotTarget.y, s.speed, false, dt, game.gameMode === 'battle');
    } else {
      moveEntityTowards(s, targetEnemy.x, targetEnemy.y, s.speed, false, dt);
    }
    if (!shoots) tick.meleeOn.set(targetEnemy, (tick.meleeOn.get(targetEnemy) || 0) + 1);
    s.patrolTarget = null;
    return true;
  }
  return false;
}

function canShelterFrom(s, tick, enemy, attacker) {
  if (game.gameMode === 'battle' || s.ancientStoneGolem || !tick.defendersCount || attacker || !enemy) return false;
  if (s.weapon !== 'fist' || getNecromancy(s)) return false;
  const toolWorker = hasAxeTool(s.tool) || hasPickaxeTool(s.tool);
  const enemyNearTownHall = Math.hypot(enemy.x - townHall.x, enemy.y - townHall.y) < 240;
  return !(toolWorker && enemyNearTownHall) && !isAloneMedic(s);
}

function isAloneMedic(s) {
  return hasToolFamily(s.tool, 'medic') && !game.settlers.some(o => o !== s && o.hp > 0 && o.role !== 'pet' &&
    (o.weapon !== 'fist' || getNecromancy(o)));
}

// In a battle, a player wall between a fighter and its target must stop all approach movement.
// Otherwise melee slotting can push the fighter against the wall and pull it back every tick.
function ownBuildingBlocksBattleLine(settler, target) {
  if (game.gameMode !== 'battle' || !settler || !target) return false;
  const dx = target.x - settler.x, dy = target.y - settler.y;
  const distance = Math.hypot(dx, dy);
  if (distance < 1) return false;
  const steps = Math.ceil(distance / 10);
  const start = getGridPos(settler.x, settler.y);
  const end = getGridPos(target.x, target.y);
  for (let i = 1; i < steps; i++) {
    const ratio = i / steps;
    const gx = getGridPos(settler.x + dx * ratio, settler.y + dy * ratio);
    if ((gx.gx === start.gx && gx.gy === start.gy) || (gx.gx === end.gx && gx.gy === end.gy)) continue;
    const building = game.buildings.find(b => {
      const position = getGridPos(b.x, b.y);
      if (position.gx !== gx.gx || position.gy !== gx.gy || b.side === 'red' || b.hp <= 0) return false;
      return !(getDefinition('buildings', b.type) || {}).walkable;
    });
    if (building) return true;
  }
  return false;
}

// (#326) On a way through the enemy's buildings (findPathAStar's, when the way round is long): the one next on
// it struck once it's in reach. True while that keeps it busy
function breakWhatsInTheWay(s) {
  const ranged = isRangedWeapon(s.weapon);
  const weapon = GAME_CONFIG.weapons[s.weapon] || GAME_CONFIG.weapons.fist;
  const reach = s.ancientStoneGolem
    ? Math.max(36, getWeaponStats(s, 'combat').range + 8)
    : ranged ? weapon.dagger.range : getWeaponStats(s, 'combat').range;
  // (#326: what's walked onto, spikes and iron traps, isn't broken: it's walked over, as the enemies walk onto the player's)
  // (#322: the building on that tile, not looked for through all of them for each of eight tiles, every tick)
  const canBreak = o => o.side === 'red' && (!o.enemyCampStructure || (game.raidActive && o.campId === game.raidCampId)) &&
    !(getDefinition('buildings', o.type) || {}).walkable;
  const pathBuilding = s.isBlockedPath && s.path?.length
    ? s.path.slice(0, 8).map(next => firstOf(game.buildings, next.x, next.y, 1,
      o => canBreak(o) && Math.abs(o.x - next.x) < 1 && Math.abs(o.y - next.y) < 1))
      .find(building => building && Math.hypot(building.x - s.x, building.y - s.y) <= reach)
    : null;
  if (!pathBuilding) return false;
  const b = pathBuilding;
  if (ranged) s.daggerTarget = b;
  performAttack(s, b.x, b.y, ranged);
  s.patrolTarget = null;
  return true;
}

// Who goes to destroy enemy tents: anyone armed, and unarmed workers only when nobody is armed
export function joinsTentAssault(s, tick) {
  if (!tick.tentAssault) return false;
  if (s.role === 'pet' || s.isPossessed) return false;
  const eligible = settler => settler.hp > 0 && !settler.isPossessed && settler.role !== 'pet';
  const soldiers = game.settlers.some(settler => eligible(settler) &&
    (settler.role === 'soldier' || settler.role === 'archer'));
  if (soldiers) return s.role === 'soldier' || s.role === 'archer';
  const toolUsers = game.settlers.some(settler => eligible(settler) &&
    (hasAxeTool(settler.tool) || hasPickaxeTool(settler.tool)));
  if (toolUsers) return hasAxeTool(s.tool) || hasPickaxeTool(s.tool);
  return true;
}

// Enemies closer than this to a settler on its way to the enemy tents get fought on the way
export const TENT_ASSAULT_FIGHT_DISTANCE = 150;

// Once a wave is down to its last few enemies, go destroy enemy tents, the nearest first; a tent the
// player pointed at first of all (goForMarkedTent)
export function clearEnemyTents(s, tick) {
  if (goForMarkedTent(s, tick)) return true;
  if (!tick.tentAssault || !joinsTentAssault(s, tick)) return false;
  if (game.enemies.some(en => (en.fromWave || en.waveSummoned) && isInsideBase(en))) return false; // (they're fought first, #261)
  let tent = null, minDist = Infinity;
  game.enemyTents.forEach(et => {
    if (!et.waveActive || (et.campStructure && (!game.raidActive || et.campId !== game.raidCampId))) return;
    const d = Math.hypot(et.x - s.x, et.y - s.y);
    if (d < minDist) { minDist = d; tent = et; }
  });
  if (!tent) return false;
  attackTent(s, tent, tick);
  return true;
}

// A tent the player pointed at (#203): up to markedSquad of the armed go and destroy it, any time, off
// their posts in a wave too (holdPost). True when this settler is one of them
export function goForMarkedTent(s, tick) {
  if (s.weapon === 'fist' || s.isPossessed || s.towerAssignment) return false;
  const tent = takeMarkedTent(s, tick);
  if (!tent) return false;
  attackTent(s, tent, tick);
  return true;
}

// Walk up to a tent and strike it (an archer: from where it has a clear shot)
function attackTent(s, tent, tick) {
  const dist = Math.hypot(tent.x - s.x, tent.y - s.y);
  const ranged = isRangedWeapon(s.weapon);
  const weapon = GAME_CONFIG.weapons[s.weapon] || GAME_CONFIG.weapons.fist;
  const attackStats = ranged ? weapon.dagger : getWeaponStats(s, 'combat');
  const attackDist = attackStats.tentReach;
  if (dist > attackDist) {
    if (!breakWhatsInTheWay(s)) moveEntityTowards(s, tent.x, tent.y, s.speed, false, tick.dt);
  } else {
    performAttack(s, tent.x, tent.y, ranged);
  }
  s.patrolTarget = null;
}

// A tent the player pointed at, for this settler, while fewer than markedSquad go for it
function takeMarkedTent(s, tick) {
  let best = null;
  for (const et of game.enemyTents) {
    if ((et.campStructure && (!game.raidActive || et.campId !== game.raidCampId)) || !et.markedTarget ||
        (tick.markedAssignments.get(et) || 0) >= GAME_CONFIG.defense.markedSquad) continue;
    if (refreshMarkedTargetAccess(et, tick) === 'blocked' || !targetAccessFor(s, et)) continue;
    if (!best || Math.hypot(et.x - s.x, et.y - s.y) < Math.hypot(best.x - s.x, best.y - s.y)) best = et;
  }
  if (best) tick.markedAssignments.set(best, (tick.markedAssignments.get(best) || 0) + 1);
  return best;
}

// ---- Guarding gatherers (#199)

// A worker far out: more than guardBeyondTiles past the edge of the base
function isFarOut(w) {
  return Math.hypot(w.x - townHall.x, w.y - townHall.y) > getBaseRadius() + GAME_CONFIG.idle.guardBeyondTiles * TILE_SIZE;
}

// Between waves, a soldier or archer with nothing else to do guards a worker gathering far out of the base:
// one each, keeping within guardRange of it on the base's side, facing out (an enemy coming at them it
// fights, as ever: fightEnemies comes first)
// (#322) What every guard of this tick looks at, made once for the tick: the settlers by id, the workers out far, and how
// many guard each (kept up as they pick), not a pass through all the settlers for each soldier
const escortOnce = onceThisTick();
const escortState = () => escortOnce(() => {
  const guarded = new Map(), byId = new Map();
  for (const o of game.settlers) { byId.set(o.id, o); if (o.guardingId) guarded.set(o.guardingId, (guarded.get(o.guardingId) || 0) + 1); }
  return { guarded, byId, far: game.settlers.filter(o => o.role === 'worker' && !o.isPossessed && isFarOut(o)) };
});
const guard = (state, s, id) => {
  if (s.guardingId === id) return;
  if (s.guardingId) state.guarded.set(s.guardingId, (state.guarded.get(s.guardingId) || 1) - 1);
  if (id) state.guarded.set(id, (state.guarded.get(id) || 0) + 1);
  s.guardingId = id;
  if (id && game.gameMode === 'endless' && !isNight()) says(s, 'dayGuard', true);
};

export function escortGatherers(s, tick) {
  const state = escortState();
  // (an archer with no arrows guards nobody, #232)
  if ((s.role !== 'soldier' && s.role !== 'archer') || s.isPossessed || s.towerAssignment || s.carrying || tick.isWaveActive || isDefenseAlert() ||
    (isArrowWeapon(s.weapon) && (!s.quiver || (s.arrows || 0) <= 0))) {
    guard(state, s, null);
    s.guardFollowing = false;
    return false;
  }
  const guardedByOthers = o => (state.guarded.get(o.id) || 0) - (s.guardingId === o.id ? 1 : 0) > 0;
  let w = s.guardingId ? state.byId.get(s.guardingId) || null : null;
  if (!w || w.role !== 'worker' || w.isIdle || !isFarOut(w)) {
    w = null;
    let best = Infinity;
    for (const o of state.far) {
      if (o.isIdle || guardedByOthers(o)) continue;
      const d = Math.hypot(o.x - s.x, o.y - s.y);
      if (d < best) { best = d; w = o; }
    }
  }
  guard(state, s, w ? w.id : null);
  if (!w) { s.guardFollowing = false; return false; }
  const range = GAME_CONFIG.idle.guardRange;
  const d = Math.max(1, Math.hypot(w.x - townHall.x, w.y - townHall.y));
  const spot = { x: w.x + (townHall.x - w.x) / d * range, y: w.y + (townHall.y - w.y) / d * range };
  s.patrolTarget = null;
  const distance = Math.hypot(spot.x - s.x, spot.y - s.y);
  if (s.guardFollowing ? distance > range * 0.2 : distance > range * 0.4) {
    s.guardFollowing = true;
    moveEntityTowards(s, spot.x, spot.y, s.speed, false, tick.dt, true);
  } else {
    s.guardFollowing = false;
    faceTowards(s, w.x + (w.x - townHall.x), w.y + (w.y - townHall.y));
  }
  return true;
}

// An archer fills its quiver at a storage (#232: it stood at its post empty before a wave with arrows in the
// stock): with a wave coming, up to full; otherwise once it's empty. Not with an enemy close (then it fights,
// restocking from a tower or the storage it's at in fightEnemies), nor on a tower (the tower's arrows)
export function restockQuiver(s, tick) {
  if (!isArrowWeapon(s.weapon) || !s.quiver || s.isPossessed || s.towerAssignment || s.carrying || !(stock.arrows > 0)) return false;
  const capacity = s.quiverCapacity || 12, have = s.arrows || 0;
  if (!(isDefenseAlert() ? have < capacity : have <= 0)) return false;
  if (getRecentAttacker(s) || game.enemies.some(en => en.hp > 0 && !isPreparingWaveEnemy(en) &&
      Math.hypot(en.x - s.x, en.y - s.y) < 160)) return false;
  const store = findNearestStorage(s);
  s.patrolTarget = null;
  if (isAtStorage(s, store)) { s.arrows = have + takeStock('arrows', capacity - have); return true; }
  walkToStorage(s, store, tick.dt);
  return true;
}
