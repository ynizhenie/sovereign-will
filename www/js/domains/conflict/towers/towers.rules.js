// Platforms (watchtowers): ranged fighters climb while there's tower duty and shoot with their own weapons;
// arrow users come down when empty (#326), while riflemen reload their magazines on the platform

import { TILE_SIZE, game, getGridPos, townHall } from '../../../engine/world/index.js';
import { getWeaponStats, isArrowWeapon, isCrossbowWeapon, isRangedWeapon } from '../../colony/equipment/index.js';
import { getReachSteps, getSettlerReach, isTileBlockedForSettler, moveEntityTowards } from '../../../engine/movement/index.js';
import { getProjectileAimPoint, hasLineOfFire, isDefenseAlert } from '../combat/index.js';
import { faceTowards, startSwing } from '../../colony/settlers/index.js';
import { playSound } from '../../../app/index.js';

// Ranged fighters climb the towers while there's tower duty (they stay up when enemies reach the base, that's
// when a tower is worth most), as long as arrow users have arrows
export function assignTowerArchers() {
  // (#326) the player's own platforms: never one of the red side's (in a battle: its archers' to climb)
  const towers = /** @type {import('../../../engine/world/types.js').Watchtower[]} */ (game.buildings.filter(building => building.type === 'watchtower' && building.side !== 'red'));
  const towerSet = new Set(towers);
  towers.forEach(tower => {
    tower.guards = (tower.guards || []).filter(guard => game.settlers.includes(guard));
  });

  game.settlers.forEach(settler => {
    if (settler.towerAssignment && (!towerSet.has(settler.towerAssignment) ||
        !settler.towerAssignment.guards.includes(settler))) {
      if (towerSet.has(settler.towerAssignment)) {
        settler.towerAssignment.guards = settler.towerAssignment.guards.filter(guard => guard !== settler);
      }
      settler.towerAssignment = null;
    }
    const usesArrows = isArrowWeapon(settler.weapon);
    const canGuard = !settler.isPossessed && settler.role === 'archer' &&
      isRangedWeapon(settler.weapon) && (usesArrows ? settler.quiver : settler.weapon === 'rifle') &&
      !settler.carrying && !settler.targetEquipment;
    const hasArrows = (settler.arrows || 0) > 0;
    const towerDutyActive = settler.towerAssignment && isTowerDutyOn(settler.towerAssignment) && (!usesArrows || hasArrows);
    if ((!towerDutyActive || !canGuard) && settler.towerAssignment) {
      releaseTowerGuard(settler);
    }
    if (!canGuard || settler.towerAssignment || game.pathTick < (settler.towerRestUntil || 0)) return;

    const tower = (!usesArrows || hasArrows) &&
      towers.find(candidate => isTowerDutyOn(candidate) && candidate.guards.length < candidate.tower.capacity);
    if (tower) {
      tower.guards.push(settler);
      settler.towerAssignment = tower;
    }
  });
}

// A tower is manned when enough enemies are about, or from the warning until the wave is beaten; (#326) in a
// battle while there's any enemy at all
export function isTowerDutyOn(tower) {
  if (game.gameMode === 'battle') return game.enemies.length > 0;
  return game.enemies.length >= tower.tower.minEnemies || isDefenseAlert();
}

// Where a guard climbs down: the free tile next to the tower (then further out) that can be walked to from
// the town hall, nearest the side it faces, so it never lands inside a wall or in a sealed pocket
export function findTowerExit(tower, settler) {
  const start = getGridPos(tower.x, tower.y);
  const hallReach = getSettlerReach({ x: townHall.x, y: townHall.y });
  const facing = Math.atan2(settler.y - tower.y, settler.x - tower.x) || 0;
  for (let ring = 1; ring <= 4; ring++) {
    let best = null, bestScore = Infinity;
    for (let dy = -ring; dy <= ring; dy++) {
      for (let dx = -ring; dx <= ring; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
        const gx = start.gx + dx, gy = start.gy + dy;
        if (isTileBlockedForSettler(gx, gy) || getReachSteps(hallReach, gx, gy) === -1) continue;
        let turn = Math.abs(Math.atan2(dy, dx) - facing) % (Math.PI * 2);
        if (turn > Math.PI) turn = Math.PI * 2 - turn;
        const score = turn + (dx !== 0 && dy !== 0 ? Math.PI / 2 : 0); // prefer a straight side to any corner
        if (score < bestScore) { bestScore = score; best = { x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 }; }
      }
    }
    if (best) return best;
  }
  // walled in from the town hall: any free tile next to it, rather than into a wall
  for (let ring = 1; ring <= 4; ring++) {
    for (let dy = -ring; dy <= ring; dy++) {
      for (let dx = -ring; dx <= ring; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) === ring && !isTileBlockedForSettler(start.gx + dx, start.gy + dy)) {
          return { x: (start.gx + dx) * TILE_SIZE + 15, y: (start.gy + dy) * TILE_SIZE + 15 };
        }
      }
    }
  }
  return { x: tower.x, y: tower.y };
}

function findTowerEntry(tower, settler) {
  const centre = getGridPos(tower.x, tower.y);
  const reach = getSettlerReach(settler, true);
  for (let ring = 1; ring <= 4; ring++) {
    const candidates = [];
    for (let dy = -ring; dy <= ring; dy++) {
      for (let dx = -ring; dx <= ring; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
        const gx = centre.gx + dx, gy = centre.gy + dy;
        if (isTileBlockedForSettler(gx, gy) || getReachSteps(reach, gx, gy) === -1) continue;
        candidates.push({ x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15, dx, dy });
      }
    }
    candidates.sort((a, b) =>
      Number(a.dx !== 0 && a.dy !== 0) - Number(b.dx !== 0 && b.dy !== 0) ||
      Math.hypot(a.x - settler.x, a.y - settler.y) - Math.hypot(b.x - settler.x, b.y - settler.y));
    if (candidates.length) return candidates[0];
  }
  return null;
}

export function releaseTowerGuard(settler) {
  const tower = settler.towerAssignment;
  if (!tower) return;
  tower.guards = tower.guards.filter(guard => guard !== settler);
  const spot = findTowerExit(tower, settler);
  settler.x = spot.x;
  settler.y = spot.y;
  settler.path = null;
  settler.towerAssignment = null;
}

export function updateTowerGuard(settler, tower, dt) {
  // up from a free tile beside it that can be walked to (not from the side a wall is on)
  const distanceToTower = Math.hypot(tower.x - settler.x, tower.y - settler.y);
  if (distanceToTower > 1) {
    if (!settler.towerEntry || settler.towerEntry.tower !== tower) {
      const point = findTowerEntry(tower, settler);
      if (!point) {
        tower.guards = tower.guards.filter(guard => guard !== settler);
        settler.towerAssignment = null;
        settler.towerEntry = null;
        settler.towerRestUntil = game.pathTick + (tower.tower.restSeconds || 10) * 60;
        return;
      }
      settler.towerEntry = { tower, x: point.x, y: point.y };
    }
    const entry = settler.towerEntry;
    if (Math.hypot(entry.x - settler.x, entry.y - settler.y) > 8) {
      moveEntityTowards(settler, entry.x, entry.y, settler.speed, false, dt);
      return;
    }
  }
  settler.towerEntry = null;

  settler.x = tower.x;
  settler.y = tower.y;

  const rifle = settler.weapon === 'rifle';
  if ((isArrowWeapon(settler.weapon) && settler.arrows <= 0) || (rifle && (settler.rifleAmmo || 0) <= 0)) return;

  // (#326) it shoots with its own bow or crossbow, as on the ground (its damage, its rate, its arrows' speed), only farther:
  // the platform adds a share to its reach, nothing else
  const stats = getWeaponStats(settler, 'combat'), reach = tower.tower.reach || 1;
  const range = stats.approach * reach;
  const target = game.enemies
    .filter(enemy => Math.hypot(enemy.x - tower.x, enemy.y - tower.y) <= range &&
      hasLineOfFire(tower.x, tower.y, enemy.x, enemy.y, true))
    .sort((a, b) => Math.hypot(a.x - tower.x, a.y - tower.y) - Math.hypot(b.x - tower.x, b.y - tower.y))[0];
  // in a battle, nothing in reach for a while (an archer on the other side's platform out of reach, say): down, and back to
  // the fight on foot, not up again for a while (in Endless it waits up there for the wave, as before)
  if (!target) {
    if (game.gameMode !== 'battle') return;
    settler.towerIdle = (settler.towerIdle || 0) + dt;
    if (settler.towerIdle > (tower.tower.idleSeconds || 4)) { settler.towerIdle = 0; settler.towerRestUntil = game.pathTick + (tower.tower.restSeconds || 10) * 60; releaseTowerGuard(settler); }
    return;
  }
  settler.towerIdle = 0;
  if ((settler.towerAttackCooldown || 0) > 0) return;

  const aim = getProjectileAimPoint(settler, target, stats.projectileSpeed, stats.projectileLife, tower.x, tower.y);
  const angle = Math.atan2(aim.y - tower.y, aim.x - tower.x);
  faceTowards(settler, target.x, target.y);
  // (#326) the guard's own weapon shows: a rifle fires a bullet, a crossbow looses a bolt with its heavy thunk;
  // and the shot is drawn, as from the ground (its next one cocked while it waits, #306)
  const bolt = isCrossbowWeapon(settler.weapon);
  playSound(rifle ? 'rifle' : bolt ? 'crossbow' : 'bow', settler);
  game.projectiles.push({
    x: tower.x,
    y: tower.y,
    vx: Math.cos(angle) * stats.projectileSpeed,
    vy: Math.sin(angle) * stats.projectileSpeed,
    damage: stats.damage * stats.multiplier,
    life: stats.projectileLife * reach,
    fromEnemy: false,
    owner: settler,
    fromTower: true,
    bolt,
    bullet: rifle
  });
  startSwing(settler, 0.3);
  if (rifle) {
    settler.rifleAmmo--;
    const cooldown = settler.rifleAmmo === 0 ? stats.reload : stats.cooldown;
    settler.attackCooldown = cooldown / (settler.battleAttackSpeed || 1);
    settler.shotAt = game.pathTick; settler.shotLen = settler.attackCooldown;
    settler.towerAttackCooldown = settler.attackCooldown;
  } else {
    settler.shotAt = game.pathTick; settler.shotLen = stats.cooldown;
    if (game.gameMode !== 'battle') settler.arrows--;
    settler.towerAttackCooldown = stats.cooldown;
  }
}
