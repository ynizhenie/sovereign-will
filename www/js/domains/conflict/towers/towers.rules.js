// Platforms (watchtowers): ranged fighters climb while there's tower duty and shoot with their own weapons;
// arrow users come down when empty (#326), while riflemen reload their magazines on the platform

import { TILE_SIZE, game, getGridPos } from '../../../engine/world/index.js';
import { getWeaponStats, isArrowWeapon, isCrossbowWeapon, isRangedWeapon } from '../../colony/equipment/index.js';
import { getReachSteps, getSettlerReach, isTileBlockedForEnemyStrict, isTileBlockedForSettler, moveEntityTowards } from '../../../engine/movement/index.js';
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

    for (const tower of towers) {
      if ((usesArrows && !hasArrows) || !isTowerDutyOn(tower) || tower.guards.length >= tower.tower.capacity) continue;
      const entry = findTowerEntry(tower, settler);
      if (!entry) continue;
      tower.guards.push(settler);
      settler.towerAssignment = tower;
      settler.towerEntry = { tower, x: entry.x, y: entry.y };
      break;
    }
  });
}

// A tower is manned when enough enemies are about, or from the warning until the wave is beaten; (#326) in a
// battle while there's any enemy at all
export function isTowerDutyOn(tower) {
  if (game.gameMode === 'battle') return game.enemies.length > 0;
  return game.enemies.length >= tower.tower.minEnemies || isDefenseAlert();
}

// A guard can only climb down to a free, orthogonally adjacent tile.
export function findTowerExit(tower, settler, isEnemy = false) {
  const start = getGridPos(tower.x, tower.y);
  const facing = Math.atan2(settler.y - tower.y, settler.x - tower.x) || 0;
  const candidates = [[1, 0], [0, 1], [-1, 0], [0, -1]]
    .map(([dx, dy]) => ({ dx, dy, gx: start.gx + dx, gy: start.gy + dy }))
    .filter(({ gx, gy }) => isEnemy ? !isTileBlockedForEnemyStrict(gx, gy) : !isTileBlockedForSettler(gx, gy));
  candidates.sort((a, b) => {
    const turn = ({ dx, dy }) => {
      let value = Math.abs(Math.atan2(dy, dx) - facing) % (Math.PI * 2);
      if (value > Math.PI) value = Math.PI * 2 - value;
      return value;
    };
    return turn(a) - turn(b);
  });
  const exit = candidates[0];
  return exit ? { x: exit.gx * TILE_SIZE + 15, y: exit.gy * TILE_SIZE + 15 } : null;
}

function findTowerEntry(tower, settler) {
  const centre = getGridPos(tower.x, tower.y);
  const reach = getSettlerReach(settler, true);
  const candidates = [[1, 0], [0, 1], [-1, 0], [0, -1]]
    .map(([dx, dy]) => ({ dx, dy, gx: centre.gx + dx, gy: centre.gy + dy }))
    .filter(({ gx, gy }) => !isTileBlockedForSettler(gx, gy) && getReachSteps(reach, gx, gy) !== -1)
    .sort((a, b) => Math.hypot(a.gx * TILE_SIZE + 15 - settler.x, a.gy * TILE_SIZE + 15 - settler.y) -
      Math.hypot(b.gx * TILE_SIZE + 15 - settler.x, b.gy * TILE_SIZE + 15 - settler.y));
  const entry = candidates[0];
  return entry ? { x: entry.gx * TILE_SIZE + 15, y: entry.gy * TILE_SIZE + 15, dx: entry.dx, dy: entry.dy } : null;
}

export function releaseTowerGuard(settler) {
  const tower = settler.towerAssignment;
  if (!tower) return;
  const spot = findTowerExit(tower, settler);
  if (!spot) return;
  tower.guards = tower.guards.filter(guard => guard !== settler);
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
    let entry = settler.towerEntry;
    const entryGrid = getGridPos(entry.x, entry.y);
    const centre = getGridPos(tower.x, tower.y);
    if (Math.abs(entryGrid.gx - centre.gx) + Math.abs(entryGrid.gy - centre.gy) !== 1 ||
        isTileBlockedForSettler(entryGrid.gx, entryGrid.gy)) {
      const point = findTowerEntry(tower, settler);
      if (!point) {
        tower.guards = tower.guards.filter(guard => guard !== settler);
        settler.towerAssignment = null;
        settler.towerEntry = null;
        settler.towerRestUntil = game.pathTick + (tower.tower.restSeconds || 10) * 60;
        return;
      }
      entry = settler.towerEntry = { tower, x: point.x, y: point.y };
    }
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
