// One step towards a target: along the path, round obstacles and other units, never onto the colony's own
// spikes; and where to stand to reach a resource

import { GAME_CONFIG } from '../../content/configs/index.js';
import { TILE_SIZE, game, getGridPos, getTileIndex } from '../world/index.js';
import { isBlighted } from '../../domains/factions/undead/index.js';
import { findPathAStar, findPathAStarPermissive, getReachSteps, getSettlerReach, hasClearEnemyLine, isTileBlockedForSettler, pathCrossesSpikes } from './pathfinding.js';
import { canEnemyMoveOutOfNaturalResource, clampEntityToBounds, collidesWithEnemyNaturalResource, collidesWithWall, collidesWithWater, getSettlerAvoidance } from './collision.js';
import { someSettlerNear } from './neighbours.js';
import { takePortal } from '../../domains/factions/demons/index.js';
import { moveEntityByRaft } from './rafts.js';

/** @type {WeakMap<object, WeakMap<object, { reach: any, tick: number, x: number, y: number, point: { x: number, y: number } | null }>>} */
const approachCaches = new WeakMap();

export function findSafeStepAroundObstacle(entity, targetX, targetY, speed) {
  let dx = targetX - entity.x;
  let dy = targetY - entity.y;
  let dist = Math.hypot(dx, dy) || 1;
  let baseAngle = Math.atan2(dy, dx);
  let best = null;
  let bestScore = Infinity;

  for (let offset = -1.5; offset <= 1.5; offset += 0.25) {
    let angle = baseAngle + offset;
    let stepX = Math.cos(angle) * Math.min(speed, 12);
    let stepY = Math.sin(angle) * Math.min(speed, 12);
    let nx = entity.x + stepX;
    let ny = entity.y + stepY;

    if (!collidesWithWall(nx, ny, entity.radius, false, !!entity.panic) && !collidesWithWater(nx, ny, entity.radius)) {
      let score = Math.hypot(nx - targetX, ny - targetY);
      if (score < bestScore) {
        bestScore = score;
        best = { x: stepX, y: stepY };
      }
    }
  }

  if (best) return best;

  for (let step = 1; step <= 8; step++) {
    for (let angle = -Math.PI; angle <= Math.PI; angle += Math.PI / 8) {
      let nx = entity.x + Math.cos(angle) * step * 1.5;
      let ny = entity.y + Math.sin(angle) * step * 1.5;
      if (!collidesWithWall(nx, ny, entity.radius, false, !!entity.panic) && !collidesWithWater(nx, ny, entity.radius)) {
        let score = Math.hypot(nx - targetX, ny - targetY);
        if (score < bestScore) {
          bestScore = score;
          best = { x: nx - entity.x, y: ny - entity.y };
        }
      }
    }
  }

  return best;
}

// A settler's step that would take it onto a spike tile from off one (its own traps: it never walks
// them, the player's possessed settler aside, which moves by hand; #326: the enemy's it walks straight onto)
export function stepsOntoSpikes(entity, vx, vy) {
  const tiles = getTileIndex();
  if (tiles.ownSpikes.size === 0 && tiles.ownTraps.size === 0) return false;
  const key = (x, y) => { const g = getGridPos(x, y); return `${g.gx * TILE_SIZE + 15},${g.gy * TILE_SIZE + 15}`; };
  const hazard = k => tiles.ownSpikes.has(k) || tiles.ownTraps.has(k); // (iron traps too, #248)
  return hazard(key(entity.x + vx, entity.y + vy)) && !hazard(key(entity.x, entity.y));
}

// (#322) A step's distance is the speed for 1/60 s. Night work uses a shorter action tick, but not a slower walk.
/** @param {((gx: number, gy: number) => boolean) | null} [extraBlocked] */
export function moveEntityTowards(entity, targetX, targetY, speed, isEnemy = false, dt = 1 / 60, smooth = false, extraBlocked = /** @type {((gx: number, gy: number) => boolean) | null} */ (null)) {
  const pace = GAME_CONFIG.daytime.drowsyPace;
  const movementDt = (entity.drowsy && pace > 0 ? dt / pace : dt) * (entity.nightTravelPace || 1);
  const startX = entity.x, startY = entity.y;
  entity.aimVx = 0;
  entity.aimVy = 0;
  if (moveEntityByRaft(entity, targetX, targetY, speed, isEnemy, movementDt, moveEntityTowardsFoot)) return;
  if (entity.ghostly) {
    entity.moveVx = 0;
    entity.moveVy = 0;
    if (movementDt <= 0) return;
    const dx = targetX - entity.x, dy = targetY - entity.y, distance = Math.hypot(dx, dy);
    if (distance > 0) {
      const ghostSpeed = isEnemy && !game.plagueMode && isBlighted(entity.x, entity.y)
        ? speed * GAME_CONFIG.blight.slowFactor : speed;
      const step = Math.min(distance, Math.max(0, ghostSpeed * GAME_CONFIG.movementScale * movementDt * 60));
      const moveVx = dx / distance * step, moveVy = dy / distance * step;
      const tileSteps = Math.max(1, Math.ceil(step / (TILE_SIZE / 2)));
      let canFly = true;
      for (let i = 1; i <= tileSteps; i++) {
        const ratio = i / tileSteps;
        const grid = getGridPos(entity.x + moveVx * ratio, entity.y + moveVy * ratio);
        if (extraBlocked && extraBlocked(grid.gx, grid.gy)) {
          canFly = false;
          break;
        }
      }
      if (canFly) {
        entity.moveVx = moveVx;
        entity.moveVy = moveVy;
        entity.x += moveVx;
        entity.y += moveVy;
        clampEntityToBounds(entity);
        const frameSteps = movementDt * 60;
        entity.aimVx = (entity.x - startX) / frameSteps;
        entity.aimVy = (entity.y - startY) / frameSteps;
        return;
      }
    } else {
      return;
    }
  }
  if (moveEntityStep(entity, targetX, targetY, speed, isEnemy, movementDt, smooth, extraBlocked) === true || movementDt <= 0) return;
  const steps = movementDt * 60;
  entity.aimVx = (entity.x - startX) / steps;
  entity.aimVy = (entity.y - startY) / steps;
}

export function moveEntityTowardsFoot(entity, targetX, targetY, speed, dt) {
  const startX = entity.x, startY = entity.y;
  entity.aimVx = 0;
  entity.aimVy = 0;
  if (dt <= 0) return;
  moveEntityStep(entity, targetX, targetY, speed, false, dt, false, () => false);
  entity.aimVx = (entity.x - startX) / (dt * 60);
  entity.aimVy = (entity.y - startY) / (dt * 60);
}

function moveEntityStep(entity, targetX, targetY, speed, isEnemy, dt, smooth, extraBlocked) {
  if (!isEnemy && !smooth) { entity.moveVx = 0; entity.moveVy = 0; }
  // the undead's blighted ground holds enemies back
  if (isEnemy && !game.plagueMode && isBlighted(entity.x, entity.y)) speed *= GAME_CONFIG.blight.slowFactor; // (#404: not in the Plague)
  // through a portal pair of its own side (#326), except while movement has a territory constraint
  if (game.buildings.length && !extraBlocked) {
    const via = takePortal(entity, targetX, targetY, isEnemy ? 'red' : 'green');
    if (via === true) return true;
    if (via) { targetX = via.x; targetY = via.y; }
  }
  speed *= GAME_CONFIG.movementScale * dt * 60;
  // terrain collision body; big units are drawn larger but must still fit one-tile gaps (30px)
  const bodyRadius = Math.min(entity.radius, 13);

  tickPathTimers(entity, isEnemy, dt);
  replanIfNeeded(entity, targetX, targetY, isEnemy, extraBlocked);
  if (isEnemy && (entity.directBlockedTimer || 0) <= 0 && hasClearEnemyLine(entity.x, entity.y, targetX, targetY, bodyRadius, !!entity.panic)) {
    stepStraightAtTarget(entity, targetX, targetY, speed, bodyRadius, isEnemy, false, extraBlocked);
    return false;
  }
  if (smooth && !isEnemy && hasClearSettlerLine(entity.x, entity.y, targetX, targetY, bodyRadius, !!entity.panic) &&
    stepStraightAtTarget(entity, targetX, targetY, speed, bodyRadius, false, true)) return false;
  if (!isEnemy && pathBlockedAhead(entity)) {
    entity.path = null;
    entity.pathRetryTimer = 0;
    return false;
  }
  if (entity.path && entity.path.length > 0) stepAlongPath(entity, targetX, targetY, speed, isEnemy, bodyRadius, smooth, extraBlocked);
  else if (!isEnemy) stepCloseToTarget(entity, targetX, targetY, speed, bodyRadius, smooth);
  return false;
}

function hasClearSettlerLine(startX, startY, targetX, targetY, radius, allowBattleBorder = false) {
  const distance = Math.hypot(targetX - startX, targetY - startY);
  if (distance < 1) return true;
  const steps = Math.ceil(distance / 10);
  const perpX = -(targetY - startY) / distance, perpY = (targetX - startX) / distance;
  for (let i = 1; i <= steps; i++) {
    const ratio = i / steps, cx = startX + (targetX - startX) * ratio, cy = startY + (targetY - startY) * ratio;
    for (const offset of [0, -radius * 0.75, radius * 0.75]) {
      const gx = Math.floor((cx + perpX * offset) / TILE_SIZE);
      const gy = Math.floor((cy + perpY * offset) / TILE_SIZE);
      if (isTileBlockedForSettler(gx, gy, allowBattleBorder)) return false;
    }
  }
  return true;
}

function tickPathTimers(entity, isEnemy, dt) {
  if (entity.pathRetryTimer > 0) entity.pathRetryTimer -= dt;
  if (entity.strictPathFailTimer > 0) entity.strictPathFailTimer -= dt;
  if (isEnemy) entity.pathTimer = (entity.pathTimer || 0) - dt;
  if (entity.directBlockedTimer > 0) entity.directBlockedTimer -= dt;
}

// (#322) at most this many enemies' searches a tick: a wave chasing settlers searched again and again; the
// rest keep the way they have a tick or two longer
const ENEMY_SEARCHES_PER_TICK = 4;
let searches = { tick: -1, count: 0 };
const SETTLER_SEARCHES_PER_TICK = 10;
let settlerSearches = { tick: -1, count: 0 };

// (#322) and at most this many tiles looked at by searches a tick, and by one: on a big map a way that isn't
// there (walled in, across water) had the search go over every tile it could reach — 90 ms, a step and the
// frames of a fifth of a second lost, every time it was tried. Past the budget the rest keep the way they
// have (or none) and are searched for again next tick. (Tiles, not time: a save loads back and goes on the
// same way, whatever the machine)
const SEARCH_NODES_PER_TICK = 3000;
let searchNodes = { tick: -1, left: 0 };
function searchNodesLeft() {
  if (searchNodes.tick !== game.pathTick) searchNodes = { tick: game.pathTick, left: SEARCH_NODES_PER_TICK };
  return searchNodes.left;
}

// A new path when there's none, the target moved, an enemy's path is a second old, and no retry is pending.
// (#322) An enemy far off minds its target moving only by a share of the way to it
/** @param {((gx: number, gy: number) => boolean) | null} extraBlocked */
function replanIfNeeded(entity, targetX, targetY, isEnemy, extraBlocked) {
  let threshold = isEnemy ? Math.max(50, Math.hypot(targetX - entity.x, targetY - entity.y) * 0.25) : 25;
  let targetChanged = !entity.pathTarget || Math.hypot(entity.pathTarget.x - targetX, entity.pathTarget.y - targetY) > threshold;
  let needsPath = !entity.path || entity.path.length === 0 || targetChanged || (isEnemy && entity.pathTimer <= 0);
  let canRetryPath = !(entity.pathRetryTimer > 0);
  if (needsPath && canRetryPath && isEnemy && entity.path && entity.path.length > 0) {
    if (searches.tick !== game.pathTick) searches = { tick: game.pathTick, count: 0 };
    if (searches.count >= ENEMY_SEARCHES_PER_TICK) return;
    searches.count++;
  }
  // (#322) and the settlers': a hundred of them all setting off in one tick (the alarm of a wave, a night's end) searched a hundred
  // ways in it; some a tick or two later (those with a way already keep it a little longer)
  if (needsPath && canRetryPath && !isEnemy) {
    if (settlerSearches.tick !== game.pathTick) settlerSearches = { tick: game.pathTick, count: 0 };
    if (settlerSearches.count >= SETTLER_SEARCHES_PER_TICK) return;
    settlerSearches.count++;
  }

  if (needsPath && canRetryPath) {
    const nodesLeft = searchNodesLeft();
    if (nodesLeft <= 0) return; // (the tick's searches are spent: this one next tick)
    // once the normal search found no way around (walled in), go straight to the breaking-through
    // search for a while instead of exploring the whole map again on every re-path
    let res = isEnemy && entity.strictPathFailTimer > 0
      ? findPathAStarPermissive(entity.x, entity.y, targetX, targetY, false, nodesLeft, !!entity.panic, extraBlocked)
      : findPathAStar(entity.x, entity.y, targetX, targetY, isEnemy, nodesLeft, !!entity.panic, extraBlocked);
    searchNodes.left -= res.looked || 0;
    if (isEnemy && res.isBlockedPath && !(entity.strictPathFailTimer > 0)) entity.strictPathFailTimer = 3;
    entity.path = res.path;
    entity.pathReached = res.reached;
    if (entity.path.length > 1) {
      // A* includes the current tile center, which can pull a unit backwards after a replan.
      const start = getGridPos(entity.x, entity.y), first = getGridPos(entity.path[0].x, entity.path[0].y);
      if (start.gx === first.gx && start.gy === first.gy) entity.path.shift();
    }
    entity.isBlockedPath = res.isBlockedPath || false;
    if (isEnemy) entity.pathViaSpikes = pathCrossesSpikes(entity); // kept while the path is dropped and retried
    entity.pathTarget = { x: targetX, y: targetY };
    if (isEnemy) entity.pathTimer = 1.0;

    if (entity.path.length === 0) {
      entity.pathRetryTimer = isEnemy ? 0.6 : 0.75;
    } else {
      entity.pathRetryTimer = 0;
    }
  }
}

// An enemy with a clear line to its target walks straight at it, eased; blocked, it drops the path for a
// fresh search and leaves the straight line for a while
/** @param {((gx: number, gy: number) => boolean) | null} [extraBlocked] */
function stepStraightAtTarget(entity, targetX, targetY, speed, bodyRadius, isEnemy, smooth = false, extraBlocked = null) {
  let directDx = targetX - entity.x;
  let directDy = targetY - entity.y;
  let directDist = Math.hypot(directDx, directDy);
  if (directDist > 0) {
    let directVx = (directDx / directDist) * speed;
    let directVy = (directDy / directDist) * speed;
    if (isEnemy || smooth) {
      entity.moveVx = (entity.moveVx || 0) * 0.8 + directVx * 0.2;
      entity.moveVy = (entity.moveVy || 0) * 0.8 + directVy * 0.2;
      directVx = entity.moveVx;
      directVy = entity.moveVy;
    }
    const step = Math.hypot(directVx, directVy);
    if (step > directDist) { directVx *= directDist / step; directVy *= directDist / step; }
    const nextX = entity.x + directVx, nextY = entity.y + directVy;
    const next = getGridPos(nextX, nextY);
    const blocked = (extraBlocked && extraBlocked(next.gx, next.gy)) || (isEnemy
      ? collidesWithEnemyNaturalResource(nextX, nextY, bodyRadius) || collidesWithWall(nextX, nextY, bodyRadius, true, !!entity.panic) || collidesWithWater(nextX, nextY, bodyRadius)
      : collidesWithWall(nextX, nextY, bodyRadius, false, !!entity.panic) || collidesWithWater(nextX, nextY, bodyRadius) || stepsOntoSpikes(entity, directVx, directVy));
    const escapingResource = isEnemy && blocked && canEnemyMoveOutOfNaturalResource(
      entity.x, entity.y, nextX, nextY, bodyRadius, !!entity.panic
    );
    if (!blocked || escapingResource) {
      entity.x += directVx;
      entity.y += directVy;
      if (isEnemy) entity.path = [];
      return true;
    }
    if (isEnemy) {
      const escape = enemyResourceEscapeStep(entity, targetX, targetY, speed, bodyRadius, extraBlocked);
      if (escape) {
        entity.x += escape.x;
        entity.y += escape.y;
        entity.path = null;
        entity.pathRetryTimer = 0;
        entity.moveVx = 0;
        entity.moveVy = 0;
        return true;
      }
      if (enemyObstacleStep(entity, targetX, targetY, speed, bodyRadius, extraBlocked)) return true;
    }
    if (smooth && !isEnemy) {
      entity.moveVx = 0;
      entity.moveVy = 0;
      return false;
    }
    if (isEnemy) {
      entity.path = null;
      entity.pathRetryTimer = 0.25;
      entity.directBlockedTimer = 1.5;
    }
  }
  if (isEnemy) entity.path = [];
  return true;
}

function enemyResourceEscapeStep(entity, targetX, targetY, speed, bodyRadius, extraBlocked) {
  let best = null, bestDistance = Infinity;
  for (let i = 0; i < 16; i++) {
    const angle = i * Math.PI / 8;
    const x = Math.cos(angle) * speed, y = Math.sin(angle) * speed;
    const nextX = entity.x + x, nextY = entity.y + y, next = getGridPos(nextX, nextY);
    if (extraBlocked && extraBlocked(next.gx, next.gy)) continue;
    if (!canEnemyMoveOutOfNaturalResource(entity.x, entity.y, nextX, nextY, bodyRadius, !!entity.panic)) continue;
    const distance = Math.hypot(targetX - nextX, targetY - nextY);
    if (distance < bestDistance) { bestDistance = distance; best = { x, y }; }
  }
  return best;
}

function enemyObstacleStep(entity, targetX, targetY, speed, bodyRadius, extraBlocked) {
  let best = null, bestDistance = Math.hypot(targetX - entity.x, targetY - entity.y);
  for (let i = 0; i < 16; i++) {
    const angle = i * Math.PI / 8;
    const x = Math.cos(angle) * speed, y = Math.sin(angle) * speed;
    const nextX = entity.x + x, nextY = entity.y + y, next = getGridPos(nextX, nextY);
    if ((extraBlocked && extraBlocked(next.gx, next.gy)) ||
        collidesWithEnemyNaturalResource(nextX, nextY, bodyRadius) ||
        collidesWithWall(nextX, nextY, bodyRadius, true, !!entity.panic) ||
        collidesWithWater(nextX, nextY, bodyRadius)) continue;
    const distance = Math.hypot(targetX - nextX, targetY - nextY);
    if (distance < bestDistance - 1e-6) { bestDistance = distance; best = { x, y }; }
  }
  if (!best) return false;
  entity.x += best.x;
  entity.y += best.y;
  entity.path = null;
  entity.pathRetryTimer = 0;
  entity.moveVx = 0;
  entity.moveVy = 0;
  return true;
}

// The world changed under the path (a resource respawned on it, a wall was built): the next tile is
// blocked now. The last node is the exact target point, not a tile to walk through.
function pathBlockedAhead(entity) {
  if (!entity.path || entity.path.length <= 1) return false;
  const nextTile = getGridPos(entity.path[0].x, entity.path[0].y);
  const hereTile = getGridPos(entity.x, entity.y);
  const stepsOffTile = nextTile.gx !== hereTile.gx || nextTile.gy !== hereTile.gy;
  if (stepsOffTile && isTileBlockedForSettler(nextTile.gx, nextTile.gy, !!entity.panic)) {
    // (#326) the enemy's building it's going to break through, on purpose
    const tiles = getTileIndex(), k = `${nextTile.gx * TILE_SIZE + 15},${nextTile.gy * TILE_SIZE + 15}`;
    return !tiles.redBuildings.has(k) && !tiles.redDoors.has(k);
  }
  return false;
}

// One step to the path's next node: eased for an enemy, steered round other settlers outside a fight, and
// round what it would walk into
/** @param {((gx: number, gy: number) => boolean) | null} [extraBlocked] */
function stepAlongPath(entity, targetX, targetY, speed, isEnemy, bodyRadius, smooth = false, extraBlocked = null) {
  const path = /** @type {{ x: number, y: number }[]} */ (entity.path);
  let nextNode = path[0];
  let dx = nextNode.x - entity.x;
  let dy = nextNode.y - entity.y;
  let dist = Math.hypot(dx, dy);

  if (dist < 8) {
    path.shift();
    if (path.length > 0) {
      nextNode = path[0];
      dx = nextNode.x - entity.x;
      dy = nextNode.y - entity.y;
      dist = Math.hypot(dx, dy);
    } else {
      // there: onto the exact point, unless that's inside something it can't walk (a campfire it cooks
      // at, a wall): it stays beside it then, never stuck inside
      if (!isEnemy && entity.pathReached) {
        const t = getGridPos(targetX, targetY);
        const targetBlocked = isTileBlockedForSettler(t.gx, t.gy, !!entity.panic) ||
          (extraBlocked && extraBlocked(t.gx, t.gy));
        if (!targetBlocked) {
          entity.x = targetX;
          entity.y = targetY;
        } else {
          const n = getGridPos(nextNode.x, nextNode.y);
          if (!isTileBlockedForSettler(n.gx, n.gy, !!entity.panic) &&
              !(extraBlocked && extraBlocked(n.gx, n.gy))) {
            entity.x = nextNode.x;
            entity.y = nextNode.y;
          }
        }
      } else if (!isEnemy) {
        entity.pathRetryTimer = 0.75;
      }
      return;
    }
  }

  if (dist > 0) {
    let vx = (dx / dist) * speed;
    let vy = (dy / dist) * speed;

    const fightingEnemy = entity.fightTarget && entity.fightTarget.hp > 0;
    if (isEnemy || smooth) {
      entity.moveVx = (entity.moveVx || 0) * 0.8 + vx * 0.2;
      entity.moveVy = (entity.moveVy || 0) * 0.8 + vy * 0.2;
      vx = entity.moveVx;
      vy = entity.moveVy;
    } else if (!fightingEnemy) {
      let avoidance = getSettlerAvoidance(entity);
      vx += avoidance.x * speed * 0.8;
      vy += avoidance.y * speed * 0.8;
      let adjustedSpeed = Math.hypot(vx, vy);
      if (adjustedSpeed > 0) {
        vx = (vx / adjustedSpeed) * speed;
        vy = (vy / adjustedSpeed) * speed;
      }
    }

    const next = getGridPos(entity.x + vx, entity.y + vy);
    const enemyBlocked = isEnemy && ((extraBlocked && extraBlocked(next.gx, next.gy)) ||
        collidesWithEnemyNaturalResource(entity.x + vx, entity.y + vy, bodyRadius) ||
        collidesWithWall(entity.x + vx, entity.y + vy, bodyRadius, true, !!entity.panic) ||
        collidesWithWater(entity.x + vx, entity.y + vy, bodyRadius));
    const escapingResource = enemyBlocked && !(extraBlocked && extraBlocked(next.gx, next.gy)) &&
      canEnemyMoveOutOfNaturalResource(entity.x, entity.y, entity.x + vx, entity.y + vy, bodyRadius, !!entity.panic);
    if (enemyBlocked && !escapingResource) {
      if (isEnemy) {
        const escape = enemyResourceEscapeStep(entity, nextNode.x, nextNode.y, speed, bodyRadius, extraBlocked);
        if (escape) {
          entity.x += escape.x;
          entity.y += escape.y;
          entity.path = null;
          entity.pathRetryTimer = 0;
          entity.moveVx = 0;
          entity.moveVy = 0;
          return;
        }
        if (enemyObstacleStep(entity, nextNode.x, nextNode.y, speed, bodyRadius, extraBlocked)) return;
      }
      entity.moveVx = 0;
      entity.moveVy = 0;
      entity.path = null;
      entity.pathRetryTimer = 0.25;
    } else if (!isEnemy && ((collidesWithWall(entity.x + vx, entity.y + vy, bodyRadius, false, !!entity.panic) && !collidesWithWall(entity.x, entity.y, bodyRadius, false, !!entity.panic)) || stepsOntoSpikes(entity, vx, vy))) {
      // the push away from other settlers can shove a settler into a rock corner: try the plain
      // path direction first, then sidestep toward the next path node (not the final target, which
      // around a corner points straight back into the rock)
      const plainVx = (dx / dist) * speed;
      const plainVy = (dy / dist) * speed;
      let fallback = !collidesWithWall(entity.x + plainVx, entity.y + plainVy, bodyRadius, false, !!entity.panic) && !stepsOntoSpikes(entity, plainVx, plainVy)
        ? { x: plainVx, y: plainVy }
        : findSafeStepAroundObstacle(entity, nextNode.x, nextNode.y, speed);
      if (fallback && stepsOntoSpikes(entity, fallback.x, fallback.y)) fallback = null;
      if (fallback) {
        if (smooth) { entity.moveVx = 0; entity.moveVy = 0; }
        entity.x += fallback.x;
        entity.y += fallback.y;
        if (!isEnemy) { entity.moveVx = fallback.x; entity.moveVy = fallback.y; }
      } else {
        entity.path = null;
      }
    } else {
      entity.x += vx;
      entity.y += vy;
      if (!isEnemy) { entity.moveVx = vx; entity.moveVy = vy; }
    }
  }
}

// No path but close to the target: a settler steps straight to it (out of something it's caught in, too)
function stepCloseToTarget(entity, targetX, targetY, speed, bodyRadius, smooth = false) {
  let directDx = targetX - entity.x;
  let directDy = targetY - entity.y;
  let directDist = Math.hypot(directDx, directDy);

  if (directDist > 2 && directDist < 45) {
    let directVx = (directDx / directDist) * speed;
    let directVy = (directDy / directDist) * speed;
    if (smooth) {
      entity.moveVx = (entity.moveVx || 0) * 0.8 + directVx * 0.2;
      entity.moveVy = (entity.moveVy || 0) * 0.8 + directVy * 0.2;
      directVx = entity.moveVx;
      directVy = entity.moveVy;
      const step = Math.hypot(directVx, directVy);
      if (step > directDist) { directVx *= directDist / step; directVy *= directDist / step; }
    }

    // (caught inside something already: it may walk out)
    if ((!collidesWithWall(entity.x + directVx, entity.y + directVy, bodyRadius, false, !!entity.panic) || collidesWithWall(entity.x, entity.y, bodyRadius, false, !!entity.panic)) && !stepsOntoSpikes(entity, directVx, directVy)) {
      entity.x += directVx;
      entity.y += directVy;
      if (!smooth) { entity.moveVx = directVx; entity.moveVy = directVy; }
    } else if (smooth) {
      entity.moveVx = 0;
      entity.moveVy = 0;
    }
  }
}

export function getResourceApproachPoint(entity, resource) {
  let resRadius = resource.radius || 14;
  let entRadius = entity.radius || 10;
  let minDistance = resRadius + entRadius + 1;
  // only consider spots the settler can actually walk to; a spot that's free but sealed off by rock
  // used to win on straight-line distance and leave the settler standing there forever
  const reach = game.settlers.includes(entity) ? getSettlerReach(entity) : null;
  let entityCache = reach && approachCaches.get(entity);
  if (reach && !entityCache) {
    entityCache = new WeakMap();
    approachCaches.set(entity, entityCache);
  }
  const cache = entityCache?.get(resource);
  if (cache && cache.reach === reach && cache.x === resource.x && cache.y === resource.y &&
      game.pathTick - cache.tick < 30) return cache.point;

  const approachDistances = [minDistance, minDistance + 3, minDistance + 6];

  for (const distance of approachDistances) {
    let best = null;
    let bestScore = Infinity;

    for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 8) {
      let x = resource.x + Math.cos(angle) * distance;
      let y = resource.y + Math.sin(angle) * distance;

      if (collidesWithWall(x, y, entRadius, false, !!entity.panic) || collidesWithWater(x, y, entRadius)) continue;

      let score = Math.hypot(x - entity.x, y - entity.y);
      if (reach) {
        const g = getGridPos(x, y);
        const steps = getReachSteps(reach, g.gx, g.gy);
        if (steps === -1) continue;
        score += steps * TILE_SIZE;
        // spread settlers working the same resource around it instead of stacking them on one spot
        // (#306: those near the spot, not everyone on the map)
        if (someSettlerNear(x, y, entRadius * 2, other => other !== entity)) score += 1000;
      }
      if (score < bestScore) {
        bestScore = score;
        best = { x, y };
      }
    }

    if (best) {
      if (reach && entityCache) entityCache.set(resource, { reach, tick: game.pathTick, x: resource.x, y: resource.y, point: best });
      return best;
    }
  }

  if (reach && entityCache) entityCache.set(resource, { reach, tick: game.pathTick, x: resource.x, y: resource.y, point: null });
  return null;
}

export function rescueSettlerFromResource(settler) {
  if (settler.towerAssignment || settler.ghostly) return;
  // solid things sit on tile centers, so only the settler's own tile can be within 14px of it
  const tile = getGridPos(settler.x, settler.y);
  const cx = tile.gx * TILE_SIZE + 15, cy = tile.gy * TILE_SIZE + 15, key = `${cx},${cy}`;
  const tiles = getTileIndex();
  if (!(tiles.trees.has(key) || tiles.solids.has(key) || tiles.rocks.has(key))) return;
  if (Math.hypot(settler.x - cx, settler.y - cy) >= 14) return;
  const blockedResource = { x: cx, y: cy };
  let dx = settler.x - blockedResource.x;
  let dy = settler.y - blockedResource.y;
  const distance = Math.hypot(dx, dy) || 1;
  const resRadius = blockedResource.radius || 14;
  const entRadius = settler.radius || 10;
  const pushDistance = resRadius + entRadius + 1;
  settler.x = blockedResource.x + (dx / distance) * pushDistance;
  settler.y = blockedResource.y + (dy / distance) * pushDistance;
  clampEntityToBounds(settler);
  settler.path = null;
  settler.pathTarget = null;
}
