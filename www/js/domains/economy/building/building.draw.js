// A damaged building looks it

import { GAME_CONFIG, getDefinition } from '../../../content/configs/index.js';
import { drawIcon, fillRichText, getResourceIconName } from '../../../ui/index.js';
import { animationTimeMs, ctx, getViewRect, getViewScale, mouse, setFont, t, viewOrigin } from '../../../engine/platform/index.js';
import { TILE_SIZE, forEachInRect, game, isBorderZone, townHall } from '../../../engine/world/index.js';
import { formatCost } from '../../colony/storage/index.js';
import { getHallRepairStep, getSmelterLimits, needsRepair } from './building.rules.js';
import { getBuildingColor, getEnemyColor, getHealthBarColor, getPlayerFaction } from '../../factions/index.js';
import { LINK, drawBackroomsWall, drawCampfireArt, drawDenArt, drawDoorArt, drawDummyArt, drawEnemyCampOutpostArt, drawHallArt, drawSmelterArt, drawSmithyArt, drawSpikesArt, drawStoneWall, drawTentArt, drawTorchPostArt, drawWallShadows, drawWarehouseArt, drawWatchtowerArt, drawWoodWall, drawWorkshopArt, pickDummyVariant, shadow } from './building.art.js';
import { drawPortal } from '../../factions/demons/index.js';
import { drawShadowPath, getDarkness, getSun, tileVariantHash } from '../../world/index.js';
import { drawPaddle, drawThingPicture } from '../../colony/settlers/index.js';

// (#425) Buildings kept as pictures, and what each one's look depends on besides where it is (anything not here, or
// moving every frame: a campfire's flames, a lit torch, a portal, a smelter's counts, is drawn each frame as before)
/** @type {Record<string, (b: any, links: number, doorLinks: number, door: any) => string | number>} */
const PICTURE_KEYS = {
  wall_wood: (b, links, doorLinks) => `${links},${doorLinks}`,
  wall_stone: (b, links) => `${links},${b.battleMazeWall ? 1 : 0}`,
  door: (b, links, doorLinks, door) => `${links},${door ? Math.round(door.open * 20) : 0},${door && door.swing ? `${door.swing.x},${door.swing.y}` : ''}`,
  iron_door: (b, links, doorLinks, door) => `${links},${door ? Math.round(door.open * 20) : 0},${door && door.swing ? `${door.swing.x},${door.swing.y}` : ''}`,
  iron_trap: b => `${b.holding ? 1 : 0},${b.bait ? 1 : 0}`,
  grave: () => '', sacrifice_circle: () => '', tent: () => '', watchtower: () => '', workshop: () => '', smithy: () => '',
  mine: () => '', warehouse: () => '', demon_den: () => '',
  spikes: b => b.usesLeft || 0,
  fish_trap: b => `${(b.baitLeft || 0) > 0 ? 1 : 0},${b.fish || 0}`,
  dung_heap: b => b.dung || 0,
  dummy: b => b.variant || '',
  cage: b => (b.captive ? 1 : 0),
  dock: b => b.pierWater ? `${b.pierWater.x},${b.pierWater.y}` : '',
  corpse_pit: b => (b.corpses || []).length,
  smelter: b => `${b.oreLoaded || 0},${b.ironProduced || 0},${b.coalLoaded || 0},${Math.round((b.smeltProgress || 0) * 10)}`
};

// A damaged building looks it: cracks spread over it as it loses hp, soot darkens it, and below a
// third of its hp some of it has fallen out. The cracks are fixed per building (by where it stands).
export function drawDamage(x, y, half, share, type = 'building') {
  if (!(share < 0.9)) return;
  const harm = 1 - Math.max(0, share);
  const h = tileVariantHash(Math.round(x), Math.round(y));
  ctx.save();
  ctx.beginPath();
  if (type === 'tent') {
    ctx.moveTo(x, y - 14); ctx.lineTo(x + 14, y + 13); ctx.lineTo(x - 14, y + 13); ctx.closePath();
  } else if (type === 'outpost-undead') {
    ctx.moveTo(x - 16, y - 11); ctx.lineTo(x - 10, y - 20); ctx.lineTo(x + 11, y - 20);
    ctx.lineTo(x + 16, y - 11); ctx.lineTo(x + 18, y - 10); ctx.lineTo(x + 15, y + 12);
    ctx.lineTo(x - 15, y + 12); ctx.lineTo(x - 18, y - 10); ctx.closePath();
  } else if (type === 'outpost-demons') {
    ctx.moveTo(x - 19, y + 9); ctx.lineTo(x - 16, y - 5); ctx.lineTo(x - 9, y - 14);
    ctx.lineTo(x + 9, y - 14); ctx.lineTo(x + 16, y - 5); ctx.lineTo(x + 19, y + 9);
    ctx.lineTo(x + 11, y + 15); ctx.lineTo(x - 11, y + 15); ctx.closePath();
  } else if (type.startsWith('outpost')) {
    ctx.moveTo(x - 17, y - 13); ctx.lineTo(x - 14, y - 17); ctx.lineTo(x + 14, y - 17);
    ctx.lineTo(x + 17, y - 13); ctx.lineTo(x + 17, y + 14); ctx.lineTo(x + 16, y + 16);
    ctx.lineTo(x - 16, y + 16); ctx.lineTo(x - 17, y + 14); ctx.closePath();
  } else if (type === 'campfire') {
    ctx.ellipse(x, y + 3, 13, 9, 0, 0, Math.PI * 2);
  } else if (type === 'corpse_pit') {
    ctx.ellipse(x, y, 13, 11, 0, 0, Math.PI * 2);
  } else if (type === 'torch') {
    ctx.roundRect(x - 6, y - 14, 12, 28, 3);
  } else if (type === 'iron_trap') {
    ctx.roundRect(x - 12, y - 10, 24, 20, 2);
  } else if (type === 'spikes') {
    ctx.roundRect(x - 14, y + 1, 28, 14, 2);
  } else if (type === 'grave' || type === 'sacrifice_circle') {
    ctx.ellipse(x, y, type === 'grave' ? 14 : 15, type === 'grave' ? 12 : 15, 0, 0, Math.PI * 2);
  } else if (type === 'dung_heap') {
    ctx.roundRect(x - 14, y - 6, 28, 20, 3);
  } else {
    ctx.roundRect(x - half + 1, y - half + 1, (half - 1) * 2, (half - 1) * 2, 3);
  }
  ctx.clip();
  ctx.fillStyle = `rgba(20, 12, 8, ${0.45 * harm})`;
  ctx.fillRect(x - half, y - half, half * 2, half * 2);
  ctx.strokeStyle = 'rgba(15, 10, 6, 0.85)'; ctx.lineWidth = 1.5; ctx.lineCap = 'round';
  const cracks = Math.min(4, 1 + Math.floor(harm * 4));
  for (let i = 0; i < cracks; i++) {
    const seed = (h >>> (i * 7)) & 127;
    // from an edge towards the middle, with a bend and a short branch
    const side = (seed + i) % 4;
    const along = ((seed % 13) / 12 - 0.5) * half * 1.6;
    const sx = x + (side === 0 ? -half : side === 1 ? half : along);
    const sy = y + (side === 2 ? -half : side === 3 ? half : along);
    const mx = sx + (x - sx) * 0.5 + ((seed % 5) - 2) * 2, my = sy + (y - sy) * 0.5 + ((seed % 7) - 3) * 1.5;
    const ex = sx + (x - sx) * (0.6 + harm * 0.5), ey = sy + (y - sy) * (0.6 + harm * 0.5);
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(mx, my); ctx.lineTo(ex, ey);
    ctx.moveTo(mx, my); ctx.lineTo(mx + ((seed % 3) - 1) * 5, my + 4);
    ctx.stroke();
  }
  if (share < 0.34) {
    // chunks broken off at two corners
    ctx.fillStyle = 'rgba(10, 8, 6, 0.75)';
    for (const [cx, cy] of [[1, -1], [-1, 1]]) {
      ctx.beginPath();
      ctx.moveTo(x + cx * half, y + cy * half); ctx.lineTo(x + cx * half * 0.45, y + cy * half); ctx.lineTo(x + cx * half, y + cy * half * 0.45);
      ctx.closePath(); ctx.fill();
    }
  }
  ctx.restore();
}

// In a build mode: the tile grid, and the tile under the pointer (red where it can't go)
export function drawBuildGrid() {
  if (game.buildMode !== 'interact') {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1;
    // (#299: the lines on the screen, in one path)
    const v = getViewRect(TILE_SIZE);
    const x0 = Math.max(0, Math.floor(v.x0 / TILE_SIZE) * TILE_SIZE), x1 = Math.min(game.WORLD_WIDTH, v.x1), y0 = Math.max(0, Math.floor(v.y0 / TILE_SIZE) * TILE_SIZE), y1 = Math.min(game.WORLD_HEIGHT, v.y1);
    ctx.beginPath();
    for (let x = x0; x < x1; x += TILE_SIZE) { ctx.moveTo(x, y0); ctx.lineTo(x, y1); }
    for (let y = y0; y < y1; y += TILE_SIZE) { ctx.moveTo(x0, y); ctx.lineTo(x1, y); }
    ctx.stroke();
    let gxIdx = Math.floor(mouse.x / TILE_SIZE);
    let gyIdx = Math.floor(mouse.y / TILE_SIZE);
    let gx = gxIdx * TILE_SIZE;
    let gy = gyIdx * TILE_SIZE;
    if (isBorderZone(gxIdx, gyIdx) && game.buildMode !== 'demolish') {
      ctx.fillStyle = 'rgba(231, 76, 60, 0.5)';
    } else {
      ctx.fillStyle = game.buildMode === 'demolish' ? 'rgba(231, 76, 60, 0.35)' : 'rgba(70, 184, 218, 0.25)';
    }
    ctx.fillRect(gx, gy, TILE_SIZE, TILE_SIZE);
  }
}

// (#279) the menu's warehouse: as one in the game, hurt as one is when the zombies get at it, and broken, a heap
// of planks
function drawMenuWarehouse() {
  const x = townHall.x, y = townHall.y, share = townHall.hp >= townHall.maxHp ? 1 : Math.max(0, townHall.hp) / townHall.maxHp;
  if (share <= 0) {
    const shadow = new Path2D();
    shadow.ellipse(x, y + 4, 15, 9, 0, 0, Math.PI * 2);
    drawShadowPath(ctx, shadow, 0.3);
    for (const [dx, dy, a, w] of [[-8, 2, 0.4, 16], [4, -3, -0.7, 14], [0, 6, 0.1, 18], [-3, -6, 1.2, 12], [8, 5, 0.9, 10]]) {
      ctx.save(); ctx.translate(x + dx, y + dy); ctx.rotate(a); ctx.fillStyle = '#6d4520'; ctx.fillRect(-w / 2, -1.5, w, 3); ctx.restore();
    }
    ctx.fillStyle = '#7b241c'; ctx.fillRect(x - 6, y - 3, 9, 4);
    return;
  }
  drawWarehouseArt(x, y);
  if (share < 1) {
    drawDamage(x, y, 13, share);
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(x - 15, y - 22, 30, 4);
    const classicColor = share > 0.4 ? '#2ecc71' : '#e74c3c';
    ctx.fillStyle = getHealthBarColor(getBuildingColor(townHall), classicColor); ctx.fillRect(x - 15, y - 22, share * 30, 4);
  }
}

function drawMenuOutpost() {
  const x = townHall.x, y = townHall.y, share = townHall.hp >= townHall.maxHp ? 1 : Math.max(0, townHall.hp) / townHall.maxHp;
  const faction = getPlayerFaction().id;
  drawEnemyCampOutpostArt(x, y, faction);
  if (share < 1) drawDamage(x, y, 20, share, `outpost-${faction}`);
}

export function drawMenuOutpostHealthBar() {
  if (game.gameMode !== 'menu' || !['fight', 'demon'].includes(game.menuScene) || townHall.hp >= townHall.maxHp) return;
  const x = townHall.x, y = townHall.y - 38;
  const share = Math.max(0, Math.min(1, townHall.hp / townHall.maxHp));
  ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(x - 24, y, 48, 6);
  const classicColor = share > 0.4 ? '#2ecc71' : '#e74c3c';
  ctx.fillStyle = getHealthBarColor(getBuildingColor(townHall), classicColor); ctx.fillRect(x - 24, y, share * 48, 6);
}

// The town hall (the demons' Hell Gate, the undead's graveyard), its health and repair. Behind the main
// menu, fights and the graveyard show an outpost; the other scenes show a warehouse.
export function drawTownHall() {
  if (game.plagueMode) return;
  if (game.gameMode === 'menu') {
    if (['fight', 'demon', 'graveyard'].includes(game.menuScene)) drawMenuOutpost();
    else drawMenuWarehouse();
    return;
  }
  const v = getViewRect(90);
  if (townHall.x < v.x0 || townHall.x > v.x1 || townHall.y < v.y0 || townHall.y > v.y1) return;
 // each faction's own, not round (building.art.js, #251)
  drawHallArt(townHall.x, townHall.y);

  drawDamage(townHall.x, townHall.y, townHall.radius - 4, townHall.hp / townHall.maxHp);
  ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.fillRect(townHall.x - 30, townHall.y - 45, 60, 8);
  ctx.fillStyle = getHealthBarColor(getBuildingColor(townHall), townHall.hp > 40 ? '#2ecc71' : '#e74c3c');
  ctx.fillRect(townHall.x - 30, townHall.y - 45, (Math.max(0, townHall.hp) / townHall.maxHp) * 60, 8);
  ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.strokeRect(townHall.x - 30, townHall.y - 45, 60, 8);

  if (townHall.hp < townHall.maxHp) {
    ctx.fillStyle = townHall.repairRequested ? '#f1c40f' : '#e74c3c';
    setFont('bold 12px sans-serif'); ctx.textAlign = 'center';
    fillRichText(ctx, townHall.repairRequested ? t('repair.hall', { cost: formatCost(getHallRepairStep().left) }) : t('repair.hallNeeded'), townHall.x, townHall.y - 52);
  }
}

// The faint tile showing where a building will stand.
export function drawBlueprintTile(type, x, y) {
  ctx.save();
  ctx.globalAlpha = 0.5;
  if (type === 'demolish_building') ctx.fillStyle = '#e74c3c';
  else if (type === 'wall_wood') ctx.fillStyle = '#8e5a2b';
  else if (type === 'wall_stone' || type === 'grave') ctx.fillStyle = '#7f8c8d';
  else if (type === 'door' || type === 'iron_door') ctx.fillStyle = '#a0522d';
  else if (type === 'wheat') ctx.fillStyle = '#f1c40f';
  else if (type === 'tent') ctx.fillStyle = '#e67e22';
  else if (type === 'portal') ctx.fillStyle = '#8e44ad';
  else if (type === 'smelter') ctx.fillStyle = '#c0392b';
  else if (type === 'watchtower') ctx.fillStyle = '#607d8b';
  else if (type === 'sapling' || type === 'apple_sapling' || type === 'palm_sapling') ctx.fillStyle = '#2ecc71';
  else if (type === 'warehouse') ctx.fillStyle = '#a47148';
  else if (type === 'demon_den') ctx.fillStyle = '#8e44ad';
  ctx.fillRect(x - 14, y - 14, 28, 28);
  ctx.restore();
}

// Blueprints: their shape, the materials still to come, the work done
export function drawBlueprints() {
  const v = getViewRect(60), visible = [];
  forEachInRect(game.blueprints, v.x0, v.y0, v.x1, v.y1, bp => visible.push(bp));
  visible.forEach(bp => {
    if (bp.replaces) return; // (an upgrade: over the building, drawUpgrades)
    drawBlueprintTile(bp.type, bp.x, bp.y);

    // materials still to be brought from storage: an orange bar of what's here
    const cost = (getDefinition('buildings', bp.type) || {}).cost;
    if (bp.needs && cost) {
      const total = Object.values(cost).reduce((a, b) => a + b, 0);
      const missing = Object.values(bp.needs).reduce((a, b) => a + b, 0);
      if (missing > 0 && total > 0) {
        ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(bp.x - 12, bp.y + 11, 24, 3);
        ctx.fillStyle = '#e67e22'; ctx.fillRect(bp.x - 12, bp.y + 11, 24 * (1 - missing / total), 3);
        drawIcon(ctx, getResourceIconName(Object.keys(bp.needs)[0]), bp.x, bp.y, 14);
      }
    }

    if (bp.type === 'demolish_building') {
      drawIcon(ctx, 'hammer', bp.x, bp.y, 16);
      ctx.fillStyle = '#e74c3c'; ctx.fillRect(bp.x - 12, bp.y + 16, (bp.progress / bp.maxProgress) * 24, 3);
    } else {
      ctx.fillStyle = '#fff'; ctx.fillRect(bp.x - 12, bp.y + 16, (bp.progress / bp.maxProgress) * 24, 3);
    }
  });
}

// An upgrade under way (a door on a wall, an iron door on a door, #248, #261): over the building it'll
// replace, the new one faint, an up arrow in its corner, how far along in a bar under it, and what's still
// to be brought
export function drawUpgrades() {
  const v = getViewRect(60), visible = [];
  forEachInRect(game.blueprints, v.x0, v.y0, v.x1, v.y1, bp => visible.push(bp));
  for (const bp of visible) {
    if (!bp.replaces) continue;
    const def = getDefinition('buildings', bp.type) || {};
    ctx.save();
    ctx.globalAlpha = 0.55; drawIcon(ctx, def.icon || bp.type, bp.x, bp.y, 18);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = '#f1c40f'; ctx.lineWidth = 2; ctx.setLineDash([4, 3]); ctx.strokeRect(bp.x - 14, bp.y - 14, 28, 28);
    ctx.setLineDash([]);
    // the up arrow, on a dark disc
    ctx.fillStyle = 'rgba(0, 0, 0, 0.6)'; ctx.beginPath(); ctx.arc(bp.x + 10, bp.y - 10, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#2ecc71'; ctx.beginPath(); ctx.moveTo(bp.x + 10, bp.y - 15); ctx.lineTo(bp.x + 14.5, bp.y - 9); ctx.lineTo(bp.x + 5.5, bp.y - 9); ctx.closePath(); ctx.fill();
    ctx.fillRect(bp.x + 8.5, bp.y - 9.5, 3, 4);
    // how far along, and the materials still to come
    ctx.fillStyle = 'rgba(0, 0, 0, 0.7)'; ctx.fillRect(bp.x - 13, bp.y + 15, 26, 5);
    ctx.fillStyle = '#2ecc71'; ctx.fillRect(bp.x - 12, bp.y + 16, 24 * Math.min(1, bp.progress / bp.maxProgress), 3);
    const missing = Object.values(bp.needs || {}).reduce((a, b) => a + b, 0);
    if (missing > 0) drawIcon(ctx, getResourceIconName(Object.keys(bp.needs || {})[0]), bp.x - 9, bp.y - 9, 11);
    ctx.restore();
  }
}

// (#326) Walls and doors join their neighbouring wall pieces.
const isWallPiece = b => b.type === 'wall_wood' || b.type === 'wall_stone' || b.type === 'door' || b.type === 'iron_door';
export function wallLinks(buildings = game.buildings) {
  // (the tiles as numbers, not lines of text: this runs every frame for the walls in view)
  const at = new Map(), K = 65536, key = (cx, cy) => (cy + 1) * K + cx + 1;
  for (const b of buildings) if (isWallPiece(b)) at.set(key(Math.round(b.x / TILE_SIZE), Math.round(b.y / TILE_SIZE)), b);
  const links = new Map(), doorLinks = new Map();
  const isDoor = b => b !== undefined && (b.type === 'door' || b.type === 'iron_door');
  for (const [k, b] of at) {
    const n = at.get(k - K), e = at.get(k + 1), s = at.get(k + K), w = at.get(k - 1);
    links.set(b, (n ? LINK.n : 0) | (e ? LINK.e : 0) | (s ? LINK.s : 0) | (w ? LINK.w : 0));
    if (b.type === 'wall_wood') doorLinks.set(b, (isDoor(n) ? LINK.n : 0) | (isDoor(e) ? LINK.e : 0) | (isDoor(s) ? LINK.s : 0) | (isDoor(w) ? LINK.w : 0));
  }
  return { links, doorLinks };
}

// A door opens as someone comes to it and shuts after (the animation is only drawn, nothing waits for it)
let lastDraw;
function doorOpening(b, dt) {
  const near = u => u.hp > 0 && Math.abs(u.x - b.x) < 26 && Math.abs(u.y - b.y) < 26;
  const wanted = game.settlers.some(near) || game.enemies.some(near) ? 1 : 0;
  const now = b.openness || 0;
  b.openness = wanted > now ? Math.min(1, now + dt * 5) : Math.max(0, now - dt * 2.5);
  return b.openness;
}

// A door opens away from the hall (or the enemy's outpost; in a battle from its side's end of the field)
function doorSwing(b, mask) {
  let home;
  if (b.side === 'red') {
    const camp = game.enemyTents.find(et => et.outpost);
    home = camp || { x: game.WORLD_WIDTH, y: game.WORLD_HEIGHT / 2 };
  } else home = game.gameMode === 'battle' ? { x: 0, y: game.WORLD_HEIGHT / 2 } : townHall;
  const dx = b.x - home.x, dy = b.y - home.y;
  const horizontalRun = !((mask & (LINK.n | LINK.s)) && !(mask & (LINK.e | LINK.w)));
  return horizontalRun ? { x: 0, y: dy >= 0 ? 1 : -1 } : { x: dx >= 0 ? 1 : -1, y: 0 };
}

// The hall's windows lit as it gets dark (over the night's dark): the humans' two, bright, each with a little glow round it
export function drawLitWindows() {
  const dark = getDarkness();
  if (dark <= 0.02 || game.plagueMode || game.gameMode === 'menu' || getPlayerFaction().id !== 'humans') return;
  const v = getViewRect(60);
  if (townHall.x < v.x0 || townHall.x > v.x1 || townHall.y < v.y0 || townHall.y > v.y1) return;
  const lit = Math.min(1, dark / 0.3); // (on early in the evening)
  const viewScale = getViewScale();
  const origin = viewOrigin(viewScale);
  ctx.save();
  ctx.translate(origin.x, origin.y);
  ctx.scale(viewScale, viewScale);
  for (const wx of [-18, 12]) {
    const x = townHall.x + wx, y = townHall.y + 9;
    ctx.globalCompositeOperation = 'screen';
    const glow = ctx.createRadialGradient(x + 3.5, y + 3, 0, x + 3.5, y + 3, 16);
    glow.addColorStop(0, `rgba(255, 190, 90, ${0.5 * lit})`); glow.addColorStop(1, 'rgba(255, 190, 90, 0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x + 3.5, y + 3, 16, 0, Math.PI * 2); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = `rgba(255, 226, 130, ${lit})`; ctx.fillRect(x + 0.5, y + 0.5, 6, 5);
    ctx.fillStyle = `rgba(92, 58, 23, ${lit})`; ctx.fillRect(x + 3, y + 0.5, 1, 5);
  }
  ctx.restore();
}

// Buildings, each kind its own way, with their damage, health and repair, and demolition marks
export function drawBuildings() {
  const now = animationTimeMs(), dt = lastDraw === undefined ? 0 : Math.min(0.1, Math.max(0, (now - lastDraw) / 1000)); lastDraw = now;
  // Wall links and building art only need this view and its neighbours. Scanning all
  // buildings on every frame made camera movement scale with the whole map.
  const v = getViewRect(90), nearby = [];
  forEachInRect(game.buildings, v.x0, v.y0, v.x1, v.y1, b => { if (!b.battleMazeWall) nearby.push(b); });
  forEachInRect(game.rafts, v.x0, v.y0, v.x1, v.y1, raft => {
    ctx.save();
    ctx.translate(raft.x, raft.y);
    ctx.rotate(raft.angle || 0);
    shadow(0, 3, 27, 13, 4);
    ctx.fillStyle = '#6d4520'; ctx.fillRect(-15, -11, 30, 22);
    ctx.fillStyle = '#a47148'; ctx.fillRect(-14, -10, 28, 20);
    ctx.strokeStyle = '#6d4520'; ctx.lineWidth = 1.5;
    for (const x of [-8, 0, 8]) { ctx.beginPath(); ctx.moveTo(x, -9); ctx.lineTo(x, 9); ctx.stroke(); }
    const passenger = raft.passenger && raft.passenger.onRaft ? raft.passenger : null;
    const fishing = passenger && passenger.tool === 'rod' && passenger.activity === 'fish' && (passenger.working || 0) > 0;
    if (passenger && passenger.carrying && passenger.carrying.type) {
      drawIcon(ctx, getResourceIconName(passenger.carrying.type), 8, 2, 8);
    }
    if (!passenger || fishing) {
      ctx.save();
      if (fishing) ctx.translate(7, 5);
      ctx.rotate(-Math.PI / 2);
      drawPaddle(0.65);
      ctx.restore();
    }
    ctx.restore();
  });
  const { links, doorLinks } = wallLinks(nearby);
  const doorStates = new Map();
  const wallShadows = nearby.filter(b => isWallPiece(b)).map(b => {
    const mask = links.get(b) || 0;
    if (b.type !== 'door' && b.type !== 'iron_door') return { x: b.x, y: b.y, type: b.type, mask };
    const state = { open: doorOpening(b, dt), swing: doorSwing(b, mask) };
    doorStates.set(b, state);
    // (its shadow in eighths of the way open: the shadows' picture is made again as one moves, not every frame of a swing)
    return { x: b.x, y: b.y, type: b.type, mask, open: Math.round(state.open * 8) / 8, swing: state.swing };
  });
  drawWallShadows(wallShadows);
  // (the sun's way in tenths: a building's picture is painted again as it moves on, its shadow with it)
  const sun = getSun(), sunStep = `${Math.round(sun.dx * 10)},${Math.round(sun.dy * 10)}`;
  nearby.sort((a, b) => {
    const doorOrder = Number(a.type === 'door' || a.type === 'iron_door') - Number(b.type === 'door' || b.type === 'iron_door');
    return doorOrder || a.y - b.y || a.x - b.x;
  }).forEach(b => {
    // (the look: building.art.js, #251; #425: for most a picture kept till what it shows changes, see settlers.pictures.js)
    const art = () => {
    if (b.type === 'wall_wood') {
      drawWoodWall(b.x, b.y, links.get(b) || 0, doorLinks.get(b) || 0);
    } else if (b.type === 'wall_stone') {
      if (b.battleMazeWall) drawBackroomsWall(b.x, b.y, links.get(b) || 0);
      else drawStoneWall(b.x, b.y, links.get(b) || 0);
    } else if (b.type === 'door' || b.type === 'iron_door') {
      const state = doorStates.get(b);
      drawDoorArt(b.x, b.y, b.type === 'iron_door', links.get(b) || 0, state.open, state.swing);
    } else if (b.type === 'iron_trap') {
      // an iron trap (#248): open, with food in it when baited; shut on whoever it holds
      shadow(b.x, b.y, 22, 18, 6); // (#326: a shadow under everything)
      if (b.holding) {
        ctx.strokeStyle = '#7f8c8d'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(b.x - 11, b.y); ctx.lineTo(b.x + 11, b.y); ctx.stroke();
      } else {
        drawIcon(ctx, 'iron_trap', b.x, b.y, 24);
        if (b.bait) drawIcon(ctx, 'food', b.x, b.y, 9);
      }
    } else if (b.type === 'grave' || b.type === 'sacrifice_circle' || b.type === 'portal') {
      if (b.type === 'portal') drawPortal(b.x, b.y, getBuildingColor(b)); // in its side's colour (#326: a battle's too)
      else { shadow(b.x, b.y + 3, b.type === 'grave' ? 18 : 26, b.type === 'grave' ? 14 : 20, 6); drawIcon(ctx, b.type, b.x, b.y, 28); } // the undead's and the demons'
    } else if (b.type === 'tent') {
      drawTentArt(b.x, b.y);
    } else if (b.type === 'spikes') {
      // stakes on a plank base (#326); a dot per use left; broken (none left): the stakes bent over, grey
      drawSpikesArt(b.x, b.y, !((b.usesLeft || 0) > 0));
      ctx.fillStyle = '#e74c3c';
      for (let i = 0; i < Math.min(b.usesLeft || 0, 5); i++) ctx.fillRect(b.x - 12 + i * 5, b.y + 13, 3, 2);
    } else if (b.type === 'watchtower') {
      // a wooden lookout, where its archer stands (drawn with the settlers)
      drawWatchtowerArt(b.x, b.y);

    } else if (b.type === 'campfire') {
      // (#326) a ring of stones, logs across, its flames while it burns (#298: while it has fuel)
      drawCampfireArt(b.x, b.y, (b.burning || 0) > 0);
      // fuel left (orange) and the piece cooking now (yellow)
      if ((b.fuelLeft || 0) > 0 || (b.cookProgress || 0) > 0) {
        const perFuel = Math.max(...Object.values(GAME_CONFIG.cooking.fuel));
        ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(b.x - 12, b.y - 20, 24, 3); ctx.fillRect(b.x - 12, b.y - 16, 24, 3);
        ctx.fillStyle = '#e67e22'; ctx.fillRect(b.x - 12, b.y - 20, 24 * Math.min(1, (b.fuelLeft || 0) / perFuel), 3);
        ctx.fillStyle = '#f1c40f'; ctx.fillRect(b.x - 12, b.y - 16, 24 * Math.min(1, b.cookProgress || 0), 3);
      }
    } else if (b.type === 'workshop') {
      drawWorkshopArt(b.x, b.y); // (#248)
    } else if (b.type === 'smithy') {
      drawSmithyArt(b.x, b.y); // (#211)
    } else if (b.type === 'mine') {
      drawIcon(ctx, 'mine', b.x, b.y, 28); // (#326, 27.10, 26: over the source)
    } else if (b.type === 'fish_trap') {
      // a fish trap (#199): a basket, a fish mark for each fish waiting in it
      drawIcon(ctx, 'fish_trap', b.x, b.y, 26);
      if (!((b.baitLeft || 0) > 0)) drawIcon(ctx, 'worms', b.x + 9, b.y + 9, 10); // (needs bait, #248)
      for (let k = 0; k < (b.fish || 0); k++) { ctx.fillStyle = '#bdc3c7'; ctx.beginPath(); ctx.ellipse(b.x - 9 + k * 6, b.y - 13, 2.5, 1.5, 0, 0, Math.PI * 2); ctx.fill(); }
    } else if (b.type === 'dock') {
      const water = b.pierWater;
      if (water) {
        const dx = water.x - b.x, dy = water.y - b.y;
        ctx.save();
        ctx.translate((b.x + water.x) / 2, (b.y + water.y) / 2);
        ctx.rotate(Math.atan2(dy, dx));
        shadow(0, 2, 38, 17, 3);
        ctx.fillStyle = '#6d4520'; ctx.fillRect(-19, -7, 38, 14);
        ctx.fillStyle = '#a47148'; ctx.fillRect(-18, -6, 36, 11);
        ctx.strokeStyle = '#6d4520'; ctx.lineWidth = 1.5;
        for (const x of [-12, -4, 4, 12]) { ctx.beginPath(); ctx.moveTo(x, -6); ctx.lineTo(x, 5); ctx.stroke(); }
        ctx.restore();
      }
      drawIcon(ctx, 'dock', b.x, b.y, 26);
    } else if (b.type === 'dung_heap') {
      // a compost heap (#232): bigger the more dung it holds
      const share = Math.min(1, (b.dung || 0) / (GAME_CONFIG.buildings.dung_heap.dungCapacity || 5));
      shadow(b.x, b.y + 6, 28, 12, 3);
      ctx.fillStyle = '#8e5a2b'; ctx.fillRect(b.x - 14, b.y + 4, 28, 8);
      ctx.strokeStyle = '#5c3a17'; ctx.lineWidth = 1; ctx.strokeRect(b.x - 14, b.y + 4, 28, 8);
      if (share > 0) {
        ctx.fillStyle = '#5c3d16'; ctx.beginPath(); ctx.ellipse(b.x, b.y + 4, 4 + 9 * share, 3 + 9 * share, 0, Math.PI, 0); ctx.fill();
        ctx.fillStyle = '#6e4a1c'; ctx.beginPath(); ctx.ellipse(b.x - 1, b.y + 4 - 6 * share, 2 + 4 * share, 1.5 + 3 * share, 0, Math.PI, 0); ctx.fill();
      }
    } else if (b.type === 'dummy') {
      // a training dummy (#199): one of its looks, picked once (#326: the commoner ones more often)
      if (!b.variant) b.variant = pickDummyVariant();
      drawDummyArt(b.x, b.y, b.variant);
    } else if (b.type === 'warehouse') {
      drawWarehouseArt(b.x, b.y);
    } else if (b.type === 'torch') {
      drawTorchPostArt(b.x, b.y, !!b.lit); // a torch post (#257): a stake, its head burning when lit
    } else if (b.type === 'demon_den') {
      drawDenArt(b.x, b.y); // the demons' den (#250)
    } else if (b.type === 'corpse_pit') {
      // a dark pit (#250), a grey body in it for each corpse it holds
      ctx.fillStyle = '#3b2a20'; ctx.beginPath(); ctx.ellipse(b.x, b.y, 13, 11, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#1b120d'; ctx.beginPath(); ctx.ellipse(b.x, b.y + 1, 10, 8, 0, 0, Math.PI * 2); ctx.fill();
      (b.corpses || []).forEach((c, i) => { ctx.fillStyle = '#7f8c8d'; ctx.beginPath(); ctx.ellipse(b.x - 5 + i * 5, b.y + (i % 2 ? 2 : -1), 5, 3, 0.4 * (i - 1), 0, Math.PI * 2); ctx.fill(); });
    } else if (b.type === 'cage') {
      // a cage (#250): who's in it behind the bars, in the enemy's colour
      shadow(b.x, b.y + 2, 26, 22, 3);
      if (b.captive) { ctx.fillStyle = getEnemyColor(); ctx.beginPath(); ctx.arc(b.x, b.y + 2, 8, 0, Math.PI * 2); ctx.fill(); }
      drawIcon(ctx, 'cage', b.x, b.y, 28);
    } else if (b.type === 'smelter') {
	  drawSmelterArt(b.x, b.y, (b.smeltProgress || 0) > 0);
	  if ((b.oreLoaded || 0) > 0) {
		ctx.fillStyle = '#34495e'; ctx.fillRect(b.x - 13, b.y - 13, 12, 10);
		ctx.fillStyle = '#ffffff'; setFont('bold 9px sans-serif'); ctx.textAlign = 'center';
		ctx.fillText(`${b.oreLoaded}`, b.x - 7, b.y - 5);
	  }
	  if ((b.ironProduced || 0) > 0) {
		ctx.fillStyle = '#bdc3c7'; ctx.fillRect(b.x + 1, b.y - 13, 12, 10);
		ctx.fillStyle = '#2c3e50'; setFont('bold 9px sans-serif'); ctx.textAlign = 'center';
		ctx.fillText(`${b.ironProduced}`, b.x + 7, b.y - 5);
	  }
	  if ((b.coalLoaded || 0) > 0) {
		ctx.fillStyle = '#1e272e'; ctx.fillRect(b.x - 11, b.y + 5, 22, 8);
		ctx.fillStyle = '#ffffff'; setFont('8px sans-serif'); ctx.textAlign = 'center';
		fillRichText(ctx, `[[coal]]${b.coalLoaded}`, b.x, b.y + 11);
	  }
	  if ((b.smeltProgress || 0) > 0) {
		ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.fillRect(b.x - 14, b.y - 19, 28, 4);
		ctx.fillStyle = '#f1c40f'; ctx.fillRect(b.x - 13, b.y - 18, 26 * Math.min(1, (b.smeltProgress || 0) / getSmelterLimits().seconds), 2);
	  }
}
    };
    const keyOf = PICTURE_KEYS[b.type];
    if (keyOf) drawThingPicture(b, `${b.type}|${sunStep}|${keyOf(b, links.get(b) || 0, doorLinks.get(b) || 0, doorStates.get(b))}`, art);
    else art();

    drawDamage(b.x, b.y, 14, b.hp / b.maxHp, b.type);

    // hp of a damaged building, and a wrench while its repair is ordered
    if (b.hp < b.maxHp) {
      const barY = b.type === 'watchtower' ? b.y - 32 : b.y - 20;
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(b.x - 12, barY, 24, 3);
      const classicColor = b.hp / b.maxHp > 0.5 ? '#f1c40f' : '#e74c3c';
      ctx.fillStyle = getHealthBarColor(getBuildingColor(b), classicColor);
      ctx.fillRect(b.x - 12, barY, Math.max(0, b.hp / b.maxHp) * 24, 3);
      if (needsRepair(b)) {
        drawIcon(ctx, 'tools', b.x + 16, barY + 1, 10);
      }
    }

    if (b.isDemolishing) {
      ctx.fillStyle = 'rgba(231, 76, 60, 0.4)';
      ctx.fillRect(b.x - 14, b.y - 14, 28, 28);
      ctx.strokeStyle = '#e74c3c'; ctx.lineWidth = 2;
      ctx.strokeRect(b.x - 14, b.y - 14, 28, 28);
    }
  });
}
