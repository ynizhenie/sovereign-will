// The demons: portals connect to every portal on their own side

import { GAME_CONFIG } from '../../../content/configs/index.js';
import { getFrontierTiles } from '../../world/index.js';
import { BORDER_MARGIN, TILE_SIZE, game, getGridPos, rand, townHall } from '../../../engine/world/index.js';
import { isTileOccupied } from '../../economy/building/index.js';
import { getEnemyFaction } from '../index.js';
import { getReachSteps, getSettlerReach, isTileBlockedForEnemyStrict, isTileBlockedForSettler } from '../../../engine/movement/index.js';
import { getBaseRadius } from '../../conflict/combat/index.js';

// Each side has its own portal network: red for the enemy, everything else for the player.
export function getPortalPairs(side = 'green') {
  const portals = game.buildings.filter(b => b.type === 'portal' && !b.raidPortal && (b.side === 'red') === (side === 'red'));
  const pairs = [];
  for (let i = 0; i < portals.length; i++) {
    for (let j = 0; j < portals.length; j++) {
      if (i !== j) pairs.push([portals[i], portals[j]]);
    }
  }
  return pairs;
}

// Use the same-side portal route that saves the most distance. Returns where to walk, null to go straight,
// or true once stepped through.
export const PORTAL_SAVING = 90; // px the way through must save to be worth it

export function takePortal(entity, targetX, targetY, side = 'green') {
  const direct = Math.hypot(targetX - entity.x, targetY - entity.y);
  /** @type {{ near: { x: number, y: number }, exit: { x: number, y: number }, route: number, toNear: number } | null} */
  let best = null;
  for (const [near, far] of getPortalPairs(side)) {
    const toNear = Math.hypot(near.x - entity.x, near.y - entity.y);
    const g = getGridPos(far.x, far.y);
    const exit = [[0, 1], [1, 0], [0, -1], [-1, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]]
      .filter(([dx, dy]) => !isTileBlockedForSettler(g.gx + dx, g.gy + dy))
      .map(([dx, dy]) => ({ x: far.x + dx * TILE_SIZE, y: far.y + dy * TILE_SIZE }))
      .sort((a, b) => Math.hypot(targetX - a.x, targetY - a.y) - Math.hypot(targetX - b.x, targetY - b.y))[0];
    if (!exit) continue;
    const route = toNear + Math.hypot(targetX - exit.x, targetY - exit.y);
    if (route + PORTAL_SAVING >= direct || (best && route >= best.route)) continue;
    best = { near, exit, route, toNear };
  }
  if (!best) return null;
  if (best.toNear > 30) return best.near;
  entity.x = best.exit.x;
  entity.y = best.exit.y;
  entity.path = null;
  entity.pathTarget = null;
  return true;
}

/** @param {number} x @param {number} y @param {{ id: number } | null} [camp] */
function addDemonPortal(x, y, camp = null) {
  const g = getGridPos(x, y);
  if (isTileBlockedForEnemyStrict(g.gx, g.gy) || isTileOccupied(x, y) ||
      getReachSteps(getSettlerReach({ x: townHall.x, y: townHall.y }), g.gx, g.gy) < 0 ||
      game.enemyTents.some(t => Math.hypot(t.x - x, t.y - y) < (camp ? 1.5 : 4) * TILE_SIZE)) return null;
  const tents = GAME_CONFIG.enemyTents;
  const portal = {
    x, y, hp: tents.hp, maxHp: tents.hp, summonTimer: 0,
    summonsLeft: tents.summonsPerWave, portal: true
  };
  if (camp) Object.assign(portal, { campStructure: true, campId: camp.id, wavePortal: true });
  game.enemyTents.push(portal);
  return portal;
}

// A portal for a demon wave opens in its camp, or exactly where that wave will emerge.
/** @param {number} x @param {number} y @param {{ id: number } | null} [camp] */
export function openDemonPortalAt(x, y, camp = null) {
  return addDemonPortal(x, y, camp);
}

// A demon's wave portal: in the camp when preparing, otherwise anywhere but near the town hall.
/** @param {{ id: number, x: number, y: number, radius: number } | null} [camp] */
export function openDemonPortal(camp = null) {
  const reach = getSettlerReach({ x: townHall.x, y: townHall.y });
  const minDist = Math.max(getEnemyFaction().minPortalTiles * TILE_SIZE, getBaseRadius() + GAME_CONFIG.portalWave.awayTiles * TILE_SIZE);
  const f = getFrontierTiles(); // (#299: within the frontier, a default map's whole)
  if (camp) {
    const centre = getGridPos(camp.x, camp.y), radius = Math.max(1, (camp.radius || 0) - 1);
    const candidates = [];
    for (let gy = centre.gy - radius; gy <= centre.gy + radius; gy++) {
      for (let gx = centre.gx - radius; gx <= centre.gx + radius; gx++) {
        if (Math.hypot(gx - centre.gx, gy - centre.gy) > radius) continue;
        const x = gx * TILE_SIZE + 15, y = gy * TILE_SIZE + 15;
        if (Math.hypot(x - townHall.x, y - townHall.y) < townHall.radius + TILE_SIZE ||
            getReachSteps(reach, gx, gy) < 0 || isTileBlockedForEnemyStrict(gx, gy) ||
            isTileOccupied(x, y) || game.enemyTents.some(t => Math.hypot(t.x - x, t.y - y) < 1.5 * TILE_SIZE)) continue;
        candidates.push({ x, y, d: Math.hypot(x - camp.x, y - camp.y) });
      }
    }
    candidates.sort((a, b) => a.d - b.d);
    for (const candidate of candidates) {
      const portal = addDemonPortal(candidate.x, candidate.y, camp);
      if (portal) return portal;
    }
    return null;
  }
  for (let attempt = 0; attempt < 200; attempt++) {
    const gx = f.gx0 + BORDER_MARGIN + Math.floor(rand() * (f.gx1 - f.gx0 + 1 - 2 * BORDER_MARGIN));
    const gy = f.gy0 + BORDER_MARGIN + Math.floor(rand() * (f.gy1 - f.gy0 + 1 - 2 * BORDER_MARGIN));
    const x = gx * TILE_SIZE + 15, y = gy * TILE_SIZE + 15;
    if (Math.hypot(x - townHall.x, y - townHall.y) < minDist || isTileOccupied(x, y) || getReachSteps(reach, gx, gy) < 0) continue;
    if (game.enemyTents.some(t => Math.hypot(t.x - x, t.y - y) < 4 * TILE_SIZE)) continue;
    return addDemonPortal(x, y);
  }
  return null;
}
