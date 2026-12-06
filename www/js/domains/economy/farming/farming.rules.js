// Farm zones and apple trees

import { GAME_CONFIG } from '../../../content/configs/index.js';
import { t } from '../../../engine/platform/index.js';
import { TILE_SIZE, game, isWithinTownHallBuffer, markTilesChanged } from '../../../engine/world/index.js';
import { growingTrees, markTreesChanged } from '../gathering/index.js';
import { isDesertTile, isSavannaTile, tileVariantHash, rainLevel } from '../../world/index.js';
import { showNotification } from '../../../ui/index.js';

// Crop zones go on clear ground; palm zones are the exception, on beach sand or nearby desert.
export function canBeFarmZone(x, y, crop) {
  if (isWithinTownHallBuffer(x, y)) return false;
  const at = o => o.x === x && o.y === y;
  const palmGround = game.beachTiles.some(at) ||
    (isDesertTile(x, y) && game.beachTiles.some(tile => Math.hypot(tile.x - x, tile.y - y) < TILE_SIZE * 2));
  if (crop === 'palm' ? !palmGround : isDesertTile(x, y) || game.beachTiles.some(at)) return false;
  if (game.waterTiles.some(at) || game.buildings.some(at) || game.blueprints.some(at)) return false;
  for (const [kind, def] of Object.entries(GAME_CONFIG.mapResources)) {
    if (def.tool && game[def.list].some(o => at(o) && !(kind === 'tree' && o.isGrowing))) return false;
  }
  return true;
}

export function toggleFarmZone(x, y, crop) {
  const existing = game.farmZones.find(z => z.x === x && z.y === y);
  if (crop === 'clear' || (existing && existing.crop === crop)) {
    if (existing) game.farmZones.splice(game.farmZones.indexOf(existing), 1);
    return;
  }
  if ((!existing || crop === 'palm' || existing.crop === 'palm') && !canBeFarmZone(x, y, crop)) {
    showNotification(t(crop === 'palm' ? 'zone.palmBadTile' : 'zone.badTile'), true);
    return;
  }
  if (existing) existing.crop = crop;
  else game.farmZones.push({ x, y, crop });
}

// A share of the map's grown trees are apple trees (GAME_CONFIG.appleTrees). Picked by a hash of the
// tile, not rand(), so the rest of the seeded game stays the same.
export function placeAppleTrees() {
  const share = GAME_CONFIG.appleTrees.share;
  for (const t of game.trees) {
    if (!t.isGrowing && !t.palm && !isSavannaTile(t.x, t.y) && tileVariantHash(t.x + 7, t.y + 13) % 1000 < share * 1000) makeAppleTree(t);
  }
}

export function makeAppleTree(tree) {
  tree.apple = true;
  tree.appleGrowth = 0;
  tree.applesReady = false;
  markTreesChanged();
  return tree;
}

export function makePalmTree(tree) {
  tree.palm = true;
  tree.coconutGrowth = 0;
  tree.coconutsReady = false;
  markTreesChanged();
  return tree;
}

// Field crops grow; saplings grow into trees; apple trees and palms grow fruit
export function growCrops(dt) {
  game.farmPlots.forEach(f => {
    const wet = f.watered || rainLevel() > 0.5; // (rain waters them, #308)
    if (f.growth < 100) f.growth += dt * (100 / GAME_CONFIG.farming.growSeconds) * (wet ? GAME_CONFIG.gear.wateringCan.growthFactor : 1); // (#306: slower)
  });

  growingTrees().forEach(t => {
    if (t.isGrowing) {
      t.growProgress = (t.growProgress || 0) + dt * (t.watered ? GAME_CONFIG.gear.wateringCan.growthFactor : 1);
      if (t.growProgress >= 20) {
        t.isGrowing = false;
        t.hp = 3;
        markTilesChanged(); // (a tree now: it blocks its tile)
      }
    } else if (t.apple && !t.applesReady) {
      t.appleGrowth += dt / GAME_CONFIG.appleTrees.growSeconds;
      if (t.appleGrowth >= 1) t.applesReady = true;
    } else if (t.palm && !t.coconutsReady) {
      t.coconutGrowth = (t.coconutGrowth || 0) + dt / GAME_CONFIG.coconutTrees.growSeconds;
      if (t.coconutGrowth >= 1) t.coconutsReady = true;
    }
  });
}
