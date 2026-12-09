// Orders in a fight the player commands (#255): a raid's camp, a battle. Taps: a unit of the player's picks
// it (again: not); an enemy, a tent or an outpost is the target of the picked one, or of everyone with none
// picked; a spot of ground, where the picked one goes to stand. Each unit fights what it was told to, else
// whoever hits it or comes close, else holds its spot; or, with the auto battle on, the nearest enemy, then
// the tents.

import { GAME_CONFIG } from '../../../content/configs/index.js';
import { t } from '../../../engine/platform/index.js';
import { game } from '../../../engine/world/index.js';
import { getWeaponStats, isRangedWeapon } from '../../colony/equipment/index.js';
import { faceTowards, getRecentAttacker, getSelectedSettler, getSelection, toggleInGroup } from '../../colony/settlers/index.js';
import { canReachByRaft, moveEntityTowards, waterTileAt } from '../../../engine/movement/index.js';
import { canReachGolemOnFoot, hasLineOfFire, hasMeleeReach, performAttack } from './combat.rules.js';
import { showNotification } from '../../../ui/index.js';

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const nearest = (from, list) => list.reduce((best, o) => (!best || dist(o, from) < dist(best, from) ? o : best), null);
const targetableEnemy = enemy => !enemy.ghostly && (!enemy.ancientStoneGolem || enemy.markedTarget) &&
  (!enemy.campGuard || (game.raidActive && enemy.campId === game.raidCampId));
const selectableEnemy = enemy => !enemy.ghostly &&
  (!enemy.campGuard || (game.raidActive && enemy.campId === game.raidCampId));
const targetableTent = tent => !tent.campStructure ||
  (game.raidActive && tent.campId === game.raidCampId);
const targetableCampBuilding = building => !building.enemyCampStructure ||
  (game.raidActive && building.campId === game.raidCampId);
const alive = o => (game.enemies.includes(o) && o.hp > 0 && targetableEnemy(o)) ||
  (game.enemyTents.includes(o) && targetableTent(o)) ||
  (game.buildings.includes(o) && o.hp > 0 && o.side === 'red' && targetableCampBuilding(o));

const nearbyTargets = (x, y) => {
  const near = (o, r) => Math.hypot(o.x - x, o.y - y) < r;
  return [
    ...game.enemies.filter(en => en.hp > 0 && selectableEnemy(en) && near(en, en.radius + 12)),
    ...game.enemyTents.filter(et => targetableTent(et) && near(et, et.outpost ? 30 : 20)),
    ...game.buildings.filter(building => building.side === 'red' && building.enemyCampStructure &&
      targetableCampBuilding(building) && near(building, (building.radius || 15) + 10))
  ];
};

// A tap in such a fight; true: it was an order
export function orderTap(x, y) {
  const near = (o, r) => Math.hypot(o.x - x, o.y - y) < r;
  const unit = nearest({ x, y }, game.settlers.filter(s => near(s, (s.visualRadius || s.radius) + 8))); // (the nearest: they stand close)
  // (#326) picked with a group: adding to it (the card's button), or another picked instead
  if (unit && game.addingToGroup && getSelectedSettler()) { toggleInGroup(unit); return true; }
  if (unit) { game.selectedSettler = game.selectedSettler === unit ? null : unit; game.selectedGroup = []; game.addingToGroup = false; return true; }
  const target = nearest({ x, y }, nearbyTargets(x, y));
  const picked = getSelection();
  if (target) {
    const told = picked.length ? picked : game.settlers;
    // (#279) tapped again, the one it was already given to (or all of them): the order's taken off
    if (target.markedTarget && told.every(s => s.orderTarget === target)) {
      for (const s of told) s.orderTarget = null;
      target.markedTarget = game.settlers.some(s => s.orderTarget === target);
      if (!target.markedTarget) {
        delete target.unreachableOrderBlocked;
        delete target.raftRequired;
      }
      return true;
    }
    for (const s of told) s.orderTarget = target;
    target.markedTarget = true;
    delete target.unreachableOrderBlocked;
    delete target.raftRequired;
    return true;
  }
  if (picked.length) { for (const s of picked) { s.orderTarget = null; s.orderSpot = { x, y }; } return true; }
  return false;
}

// Walk up to a target and strike it (an archer: from where it has a clear shot; a tent from its reach)
function strike(s, target, dt) {
  const structure = game.enemyTents.includes(target) || game.buildings.includes(target);
  const ranged = structure && isRangedWeapon(s.weapon);
  const weapon = GAME_CONFIG.weapons[s.weapon] || GAME_CONFIG.weapons.fist;
  const combat = ranged ? weapon.dagger : getWeaponStats(s, 'combat');
  const tent = game.enemyTents.includes(target);
  const reach = tent ? combat.tentReach + (target.outpost ? 10 : 0)
    : structure ? combat.range
      : combat.approach + (target.radius || 10);
  const bow = isRangedWeapon(s.weapon);
  if (dist(s, target) > reach || (!structure && !hasMeleeReach(s, target)) ||
      (bow && !ranged && !hasLineOfFire(s.x, s.y, target.x, target.y))) moveEntityTowards(s, target.x, target.y, s.speed, false, dt);
  else { faceTowards(s, target.x, target.y); performAttack(s, target.x, target.y, ranged, target); }
}

// One unit's tick under orders (auto: the auto battle). Its spot: where it stood when the fight began,
// unless it was told another
export function fightByOrders(s, dt, auto) {
  if (!s.orderSpot) s.orderSpot = { x: s.x, y: s.y };
  if (s.orderTarget && !alive(s.orderTarget)) s.orderTarget = null;
  if (s.orderTarget?.ancientStoneGolem && !canReachGolemOnFoot(s, s.orderTarget) &&
      !canReachByRaft(s, s.orderTarget)) {
    s.orderTarget = null;
    return;
  }
  const outOfArrows = game.gameMode !== 'battle' && isRangedWeapon(s.weapon) && (!s.quiver || (s.arrows || 0) <= 0);
  const attacker = getRecentAttacker(s);
  const hitter = attacker && game.enemies.includes(attacker) && targetableEnemy(attacker) ? attacker : null;
  let target = null;
  // (#326) told to break a tent or an outpost and hit meanwhile: the one hitting it first, then back to the tent
  const told = s.orderTarget && hitter && game.enemyTents.includes(s.orderTarget) ? hitter : s.orderTarget;
  const structureOrder = s.orderTarget &&
    (game.enemyTents.includes(s.orderTarget) || game.buildings.includes(s.orderTarget));
  if (outOfArrows) target = structureOrder ? s.orderTarget : null;
  else {
    if (auto) target = told || hitter || nearest(s, [
      ...game.enemies.filter(en => en.hp > 0 && targetableEnemy(en) &&
        (!en.ancientStoneGolem || canReachGolemOnFoot(s, en) || canReachByRaft(s, en))),
      ...game.enemyTents.filter(targetableTent),
      ...game.buildings.filter(building => building.side === 'red' && building.enemyCampStructure && targetableCampBuilding(building))
    ]);
    else target = told || hitter || nearest(s, game.enemies.filter(en => en.hp > 0 && targetableEnemy(en) &&
      (!en.ancientStoneGolem || canReachGolemOnFoot(s, en) || canReachByRaft(s, en)) && dist(en, s) < 90));
  }
  if (target) { strike(s, target, dt); return; }
  if (dist(s, s.orderSpot) > 8) moveEntityTowards(s, s.orderSpot.x, s.orderSpot.y, s.speed, false, dt);
}

// (#326) In Endless, the player's own orders by tap (the selected settler and its group): an enemy (or a tent) to
// fight till it's down, then back to work; a spot to go to and stand at while it's picked, fighting what comes
// close; picked no more, back to work, unless it was told to hold (its card's Hold: till Free). A behaviour of
// every settler's (and a pet's), after a panic
export function followCommand(s, tick) {
  if (game.gameMode !== 'endless' || s.raider || (!s.orderTarget && !s.orderSpot)) return false;
  if (s.orderSpot && !s.holdOrder && !getSelection().includes(s)) { delete s.orderSpot; if (!s.orderTarget) return false; }
  if (s.asleep) { s.asleep = false; s.sleepSpot = null; }
  if (s.petSleep > 0) s.petSleep = 0;
  const spotGiven = !!s.orderSpot;
  fightByOrders(s, tick.dt, false);
  if (!spotGiven) {
    delete s.orderSpot;
    if (!s.orderTarget) return false; // (down: back to work)
  }
  s.patrolTarget = null;
  return true;
}

// (#326) Orders by tap for those picked in Endless: an enemy (or a tent) at (x, y) is theirs to fight, else they go
// and hold the spot. True when it was an order
export function commandTap(picked, x, y) {
  if (!picked.length) return false;
  const near = (o, r) => Math.hypot(o.x - x, o.y - y) < r;
  const target = nearest({ x, y }, nearbyTargets(x, y));
  const waterTarget = target ? null : waterTileAt(x, y);
  let orderedTarget = false;
  let unreachableWater = false;
  for (const s of picked) {
    if (waterTarget && !canReachByRaft(s, waterTarget)) {
      unreachableWater = true;
      continue;
    }
    s.order = null;
    if (target?.ancientStoneGolem && !canReachGolemOnFoot(s, target) && !canReachByRaft(s, target)) {
      s.orderTarget = null;
      delete s.orderSpot;
      s.path = null;
      continue;
    }
    if (target) { s.orderTarget = target; orderedTarget = true; }
    else { s.orderTarget = null; s.orderSpot = { x, y }; }
    s.path = null;
  }
  if (target && (orderedTarget || target.ancientStoneGolem)) target.markedTarget = true;
  if (unreachableWater) showNotification(t('order.noRoute'), true);
  return true;
}

// Orders off a unit (the fight over)
export function clearOrders(s) {
  s.order = null;
  delete s.orderTarget; delete s.orderSpot; delete s.holdOrder;
}

// (#326) The card's Hold: those picked stand where they are (or where they were sent) till Free, picked or not
export function holdPosition(s) {
  s.order = null;
  if (!s.orderSpot) s.orderSpot = { x: s.x, y: s.y };
  s.holdOrder = true; s.path = null;
}
