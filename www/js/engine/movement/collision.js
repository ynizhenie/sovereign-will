// Bodies and what stops them: walls, water, natural obstacles, and the map's edge

import { BORDER_MARGIN, TILE_SIZE, game, getGridPos, getTileIndex, townHall } from '../world/index.js';
import { forEachEnemyNear, forEachSettlerNear, refreshMovingBuckets } from './neighbours.js';

export function collidesWithBoxList(x, y, radius, objects, halfSize) {
  return objects.some(object => {
    const closestX = Math.max(object.x - halfSize, Math.min(x, object.x + halfSize));
    const closestY = Math.max(object.y - halfSize, Math.min(y, object.y + halfSize));
    const dx = x - closestX;
    const dy = y - closestY;
    return dx * dx + dy * dy < radius * radius;
  });
}

// Box collision against what occupies the tiles around (x, y). Everything solid sits on a tile center,
// so only the few nearby tiles need checking instead of every object on the map.
// kinds: [[tileIndex set name, box half size], ...]
// (#299) a kind's tiles as a grid (gy * COLS + gx), made from the tile index's set the first time it's asked
// for and kept with that index: looking a tile up by a "x,y" string thousands of times a tick was slow
// (keyed by the set itself: a set the index kept, its grid kept too)
/** @type {WeakMap<Set<string>, Uint8Array>} */
const kindGrids = new WeakMap();
function kindGrid(tiles, set) {
  let grid = kindGrids.get(tiles[set]);
  if (!grid || grid.length !== game.COLS * game.ROWS) {
    grid = new Uint8Array(game.COLS * game.ROWS);
    for (const key of tiles[set]) {
      const comma = key.indexOf(','), gx = (Number(key.slice(0, comma)) - 15) / TILE_SIZE, gy = (Number(key.slice(comma + 1)) - 15) / TILE_SIZE;
      if (Number.isInteger(gx) && Number.isInteger(gy) && gx >= 0 && gy >= 0 && gx < game.COLS && gy < game.ROWS) grid[gy * game.COLS + gx] = 1;
    }
    kindGrids.set(tiles[set], grid);
  }
  return grid;
}

export function collidesWithTiles(x, y, radius, kinds) {
  const tiles = getTileIndex();
  const span = Math.ceil((radius + 15) / TILE_SIZE);
  const g = getGridPos(x, y);
  for (let gy = g.gy - span; gy <= g.gy + span; gy++) {
    if (gy < 0 || gy >= game.ROWS) continue;
    for (let gx = g.gx - span; gx <= g.gx + span; gx++) {
      if (gx < 0 || gx >= game.COLS) continue;
      const cx = gx * TILE_SIZE + 15, cy = gy * TILE_SIZE + 15, at = gy * game.COLS + gx;
      for (const [set, halfSize] of kinds) {
        if (!kindGrid(tiles, set)[at]) continue;
        const dx = x - Math.max(cx - halfSize, Math.min(x, cx + halfSize));
        const dy = y - Math.max(cy - halfSize, Math.min(y, cy + halfSize));
        if (dx * dx + dy * dy < radius * radius) return true;
      }
    }
  }
  return false;
}

export const WALL_COLLISION_KINDS = [['walls', 14], ['redDoors', 14], ['rocks', 14], ['water', 15], ['trees', 12], ['solids', 12]];
// (#326) an enemy goes through its own doors (the red side's): a wall to the player's
const ENEMY_WALL_KINDS = WALL_COLLISION_KINDS.filter(([set]) => set !== 'redDoors');
const ENEMY_NON_RESOURCE_WALL_KINDS = ENEMY_WALL_KINDS.filter(([set]) => set !== 'trees' && set !== 'solids');
const ENEMY_NATURAL_RESOURCE_KINDS = [['trees', 14], ['solids', 14]];

function getTileCollisionDepths(x, y, radius, kinds) {
  const tiles = getTileIndex(), span = Math.ceil((radius + 15) / TILE_SIZE), g = getGridPos(x, y);
  const depths = new Map();
  for (let gy = g.gy - span; gy <= g.gy + span; gy++) {
    if (gy < 0 || gy >= game.ROWS) continue;
    for (let gx = g.gx - span; gx <= g.gx + span; gx++) {
      if (gx < 0 || gx >= game.COLS) continue;
      const cx = gx * TILE_SIZE + 15, cy = gy * TILE_SIZE + 15, at = gy * game.COLS + gx;
      for (const [set, halfSize] of kinds) {
        if (!kindGrid(tiles, set)[at]) continue;
        const dx = x - Math.max(cx - halfSize, Math.min(x, cx + halfSize));
        const dy = y - Math.max(cy - halfSize, Math.min(y, cy + halfSize));
        const distance = Math.hypot(dx, dy);
        if (distance < radius) {
          const exitDistance = Math.min(radius + halfSize - Math.abs(x - cx), radius + halfSize - Math.abs(y - cy));
          depths.set(at, Math.max(depths.get(at) || 0, exitDistance));
        }
      }
    }
  }
  return depths;
}

export function canEnemyMoveOutOfNaturalResource(x, y, nextX, nextY, radius, allowBattleBorder = false) {
  const currentDepths = getTileCollisionDepths(x, y, radius, ENEMY_NATURAL_RESOURCE_KINDS);
  if (!currentDepths.size) return false;
  const nextDepths = getTileCollisionDepths(nextX, nextY, radius, ENEMY_NATURAL_RESOURCE_KINDS);
  let currentDepth = 0, nextDepth = 0;
  for (const depth of currentDepths.values()) currentDepth += depth;
  for (const [tile, depth] of nextDepths) {
    const previousDepth = currentDepths.get(tile);
    if (previousDepth === undefined || depth > previousDepth + 1e-6) return false;
    nextDepth += depth;
  }
  if (nextDepth >= currentDepth - 1e-6) return false;
  if (!allowBattleBorder && game.gameMode === 'battle') {
    const edge = BORDER_MARGIN * TILE_SIZE;
    if (nextX - radius < edge || nextY - radius < edge || nextX + radius > game.WORLD_WIDTH - edge || nextY + radius > game.WORLD_HEIGHT - edge) return false;
  }
  if (!game.plagueMode && Math.hypot(nextX - townHall.x, nextY - townHall.y) < townHall.radius + radius) return false;
  return !collidesWithTiles(nextX, nextY, radius, ENEMY_NON_RESOURCE_WALL_KINDS);
}

export function collidesWithWall(x, y, radius, isEnemy = false, allowBattleBorder = false) {
  if (!allowBattleBorder && game.gameMode === 'battle') {
    const edge = BORDER_MARGIN * TILE_SIZE;
    if (x - radius < edge || y - radius < edge || x + radius > game.WORLD_WIDTH - edge || y + radius > game.WORLD_HEIGHT - edge) return true;
  }
  if (!game.plagueMode && Math.hypot(x - townHall.x, y - townHall.y) < townHall.radius + radius) return true;
  return collidesWithTiles(x, y, radius, isEnemy ? ENEMY_WALL_KINDS : WALL_COLLISION_KINDS);
}

export function collidesWithWater(x, y, radius) {
  return collidesWithTiles(x, y, radius, [['water', 15]]);
}

export function getSettlerAvoidance(entity) {
  let avoidX = 0;
  let avoidY = 0;
  // (#306) only nearby units, out of the tick's picture of where everyone is: asking all of
  // them for each of them was the most expensive thing in a big colony's tick
  forEachSettlerNear(entity.x, entity.y, 38, other => {
    if (other === entity || other.asleep) return; // (#279: one asleep lies on the ground: stepped over, not walked round; round a tent they hemmed everyone in)
    let dx = entity.x - other.x;
    let dy = entity.y - other.y;
    let distance = Math.hypot(dx, dy);
    if (distance >= 38) return;
    if (distance === 0) {
      dx = entity.id % 2 === 0 ? 1 : -1;
      dy = 0;
      distance = 1;
    }
    let strength = (38 - distance) / 38;
    avoidX += (dx / distance) * strength;
    avoidY += (dy / distance) * strength;
  });
  return { x: avoidX, y: avoidY };
}

export function collidesWithEnemyNaturalResource(x, y, radius) {
  return collidesWithTiles(x, y, radius, [['trees', 14], ['solids', 14]]);
}

export function separateSettlersFromEnemies() {
  if (!game.enemies.length || !game.settlers.length) return;
  for (let round = 0; round < 4; round++) {
    if (!separateSettlersFromEnemiesOnce()) return;
  }
}

function separateSettlersFromEnemiesOnce() {
  refreshMovingBuckets();
  let maxEnemyRadius = 0;
  for (const en of game.enemies) maxEnemyRadius = Math.max(maxEnemyRadius, en.radius || 0);
  let moved = false;
  for (const s of game.settlers) {
    if (s.towerAssignment || s.ghostly) continue; // up in a watchtower; (#314) a ghost: through everyone
    const sRadius = s.visualRadius || s.radius;
    forEachEnemyNear(s.x, s.y, sRadius + maxEnemyRadius, en => {
      if (en.ghostly) return;
      let dx = s.x - en.x, dy = s.y - en.y;
      const reach = sRadius + en.radius;
      if (Math.abs(dx) >= reach || Math.abs(dy) >= reach) return;
      let dist = Math.hypot(dx, dy);
      const overlap = reach - dist;
      if (overlap <= 0) return;
      if (dist === 0) { dx = 1; dy = 0; dist = 1; }
      const nx = dx / dist, ny = dy / dist;
      const canMove = (unit, share, sign) => !collidesWithWall(unit.x + sign * nx * overlap * share, unit.y + sign * ny * overlap * share, Math.min(unit.radius, 13));
      let settlerShare = 0.5, enemyShare = 0.5;
      if (!canMove(s, 0.5, 1)) { settlerShare = 0; enemyShare = canMove(en, 1, -1) ? 1 : 0; }
      else if (!canMove(en, 0.5, -1)) { enemyShare = 0; settlerShare = canMove(s, 1, 1) ? 1 : 0; }
      if (!settlerShare && !enemyShare) {
        // Both are pinned along the line between them. Make room along the wall instead.
        const step = Math.min(overlap, 5);
        for (const sign of [-1, 1]) {
          const x = en.x - ny * step * sign, y = en.y + nx * step * sign;
          if (collidesWithWall(x, y, Math.min(en.radius, 13), true)) continue;
          en.x = x; en.y = y;
          moved = true;
          return;
        }
        return;
      }
      s.x += nx * overlap * settlerShare; s.y += ny * overlap * settlerShare;
      en.x -= nx * overlap * enemyShare; en.y -= ny * overlap * enemyShare;
      moved = true;
    });
  }
  return moved;
}

// In the world; (#326) in a battle, off the red strip round the field too, but for one fleeing in a panic
export function clampEntityToBounds(ent) {
  const edge = game.gameMode === 'battle' && !ent.panic ? BORDER_MARGIN * TILE_SIZE : 0;
  ent.x = Math.max(edge + ent.radius, Math.min(game.WORLD_WIDTH - edge - ent.radius, ent.x));
  ent.y = Math.max(edge + ent.radius, Math.min(game.WORLD_HEIGHT - edge - ent.radius, ent.y));
}

export function ejectEntitiesFromTile(x, y) {
  const allEntities = [...game.settlers, ...game.enemies];
  allEntities.forEach(ent => {
    if (!ent.ghostly && Math.abs(ent.x - x) < 16 + ent.radius && Math.abs(ent.y - y) < 16 + ent.radius) {
      const offsets = [
        {x: 0, y: -TILE_SIZE}, {x: 0, y: TILE_SIZE}, {x: -TILE_SIZE, y: 0}, {x: TILE_SIZE, y: 0}
      ];
      for (let off of offsets) {
        let nx = x + off.x, ny = y + off.y;
        if (!collidesWithWall(nx, ny, ent.radius)) {
          ent.x = nx; ent.y = ny;
          break;
        }
      }
    }
  });
}
