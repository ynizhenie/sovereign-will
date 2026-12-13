// The field's midline while placing, and the winner

// ---- Drawing and the panel

import { canvas, ctx, screenPixelRatio, t } from '../../engine/platform/index.js';
import { GAME_CONFIG } from '../../content/configs/index.js';
import { game, TILE_SIZE } from '../../engine/world/index.js';
import { sides } from '../../domains/factions/index.js';
import { areShadowsEnabled, getSun, tileVariantHash } from '../../domains/world/index.js';
import { drawBackroomsWall } from '../../domains/economy/building/index.js';
import { battle, getBackroomsMazeVersion, getCoreZone, getEncirclementZone } from './battle.setup.js';

/** @type {{ key: string, canvas: HTMLCanvasElement | null }} */
let backroomsFloor = { key: '', canvas: null };

export function drawBackroomsFloor() {
  const key = `${game.WORLD_WIDTH}x${game.WORLD_HEIGHT}:${battle.time}:${areShadowsEnabled()}:${getBackroomsMazeVersion()}`;
  let floor = backroomsFloor.canvas;
  if (!floor || backroomsFloor.key !== key) {
    const canvas = document.createElement('canvas');
    canvas.width = game.WORLD_WIDTH;
    canvas.height = game.WORLD_HEIGHT;
    const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
    g.fillStyle = '#b7a45e';
    g.fillRect(0, 0, game.WORLD_WIDTH, game.WORLD_HEIGHT);
    for (let y = 0; y < game.WORLD_HEIGHT; y += 30) {
      for (let x = 0; x < game.WORLD_WIDTH; x += 30) {
        const gx = x / 30, gy = y / 30;
        const hash = Math.imul(gx + 1, 374761393) ^ Math.imul(gy + 1, 668265263);
        g.fillStyle = ['#c5b66e', '#c2b16a', '#c8b972', '#bead65'][hash & 3];
        g.fillRect(x, y, 30, 30);
        g.fillStyle = 'rgba(255, 242, 174, 0.14)';
        g.fillRect(x, y, 30, 1);
        g.fillStyle = 'rgba(101, 81, 37, 0.12)';
        g.fillRect(x, y + 29, 30, 1);
        g.fillStyle = 'rgba(94, 75, 35, 0.1)';
        g.fillRect(x + 5 + ((hash >>> 4) & 15), y + 6 + ((hash >>> 9) & 14), 2, 2);
        if ((hash & 7) === 0) g.fillRect(x + 18, y + 20, 3, 1);
      }
    }
    const walls = game.buildings.filter(wall => wall.battleMazeWall);
    if (areShadowsEnabled() && walls.length) {
      const sun = getSun(), height = 18, ox = sun.dx * height, oy = sun.dy * height;
      const shadow = new Path2D();
      for (const wall of walls) {
        shadow.rect(wall.x - TILE_SIZE / 2 + Math.min(0, ox), wall.y - TILE_SIZE / 2 + Math.min(0, oy),
          TILE_SIZE + Math.abs(ox), TILE_SIZE + Math.abs(oy));
      }
      g.save();
      g.globalAlpha = sun.alpha;
      g.fillStyle = '#000';
      g.fill(shadow);
      g.restore();
    }
    for (const wall of walls) drawBackroomsWall(wall.x, wall.y, wall.battleMazeMask || 0, g);
    backroomsFloor = { key, canvas };
    floor = canvas;
  }
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(floor, 0, 0, game.WORLD_WIDTH, game.WORLD_HEIGHT);
  ctx.restore();
}

/** @type {Record<string, [string, string]>} */
const BACKROOMS_GROUND_COLORS = {
  grass: ['#2d4a22', '#527f3d'],
  water: ['#2c83bd', '#85c1e9'],
  sand: ['#c9a66b', '#e0c58f'],
  savanna: ['#77763a', '#a4a15b']
};

/** @param {{ gx: number, gy: number, ground?: string }[]} environment */
export function drawBackroomsGroundTiles(environment) {
  for (const entry of environment) {
    const colors = entry.ground ? BACKROOMS_GROUND_COLORS[entry.ground] : undefined;
    if (!colors) continue;
    const x = entry.gx * TILE_SIZE, y = entry.gy * TILE_SIZE, hash = tileVariantHash(entry.gx, entry.gy);
    ctx.fillStyle = colors[0];
    ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, TILE_SIZE, TILE_SIZE);
    ctx.clip();
    if (entry.ground === 'water') {
      ctx.globalAlpha = 0.7;
      ctx.strokeStyle = colors[1];
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 2; i++) {
        const row = y + 9 + i * 11 + (hash >>> (i * 5) & 3);
        ctx.beginPath();
        ctx.moveTo(x + 4, row);
        ctx.lineTo(x + 10, row - 2);
        ctx.lineTo(x + 16, row);
        ctx.lineTo(x + 22, row - 2);
        ctx.lineTo(x + 27, row);
        ctx.stroke();
      }
    } else for (let i = 0; i < 3; i++) {
      const value = hash >>> (i * 7);
      ctx.globalAlpha = 0.3;
      ctx.fillStyle = i % 2 ? colors[1] : 'rgba(0, 0, 0, 0.3)';
      ctx.beginPath();
      ctx.ellipse(x + 4 + value % 23, y + 4 + (value >>> 5) % 23, 5 + (value >>> 10) % 5,
        3 + (value >>> 15) % 4, (value % 6) / 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
  }
}

export function drawBattleOverlay() {
  const highlighted = battle.phase === 'setup' || battle.fieldHighlight === 'always';
  if (highlighted) {
    ctx.save();
    ctx.globalAlpha = 0.06;
    const green = sides.battle.green;
    const red = sides.battle.red;
    if (battle.layout === 'encirclement') {
      const zone = getEncirclementZone();
      ctx.fillStyle = red;
      ctx.fillRect(0, 0, zone.left, game.WORLD_HEIGHT);
      ctx.fillRect(zone.right, 0, game.WORLD_WIDTH - zone.right, game.WORLD_HEIGHT);
      ctx.fillStyle = green;
      ctx.fillRect(zone.left, 0, zone.right - zone.left, game.WORLD_HEIGHT);
    } else if (battle.layout === 'core') {
      const zone = getCoreZone();
      ctx.fillStyle = red;
      ctx.fillRect(0, 0, game.WORLD_WIDTH, zone.top);
      ctx.fillRect(0, zone.bottom, game.WORLD_WIDTH, game.WORLD_HEIGHT - zone.bottom);
      ctx.fillRect(0, zone.top, zone.left, zone.bottom - zone.top);
      ctx.fillRect(zone.right, zone.top, game.WORLD_WIDTH - zone.right, zone.bottom - zone.top);
      ctx.fillStyle = green;
    } else {
      ctx.fillStyle = green;
      ctx.fillRect(0, 0, game.WORLD_WIDTH / 2, game.WORLD_HEIGHT);
      ctx.fillStyle = red;
      ctx.fillRect(game.WORLD_WIDTH / 2, 0, game.WORLD_WIDTH / 2, game.WORLD_HEIGHT);
    }
    ctx.restore();
  }
  if (!highlighted) return;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
  ctx.lineWidth = 3;
  ctx.setLineDash([12, 8]);
  ctx.beginPath();
  if (battle.layout === 'encirclement') {
    const zone = getEncirclementZone();
    ctx.moveTo(zone.left, 0); ctx.lineTo(zone.left, game.WORLD_HEIGHT);
    ctx.moveTo(zone.right, 0); ctx.lineTo(zone.right, game.WORLD_HEIGHT);
  } else if (battle.layout === 'core') {
    const zone = getCoreZone();
    ctx.rect(zone.left, zone.top, zone.right - zone.left, zone.bottom - zone.top);
  } else {
    ctx.moveTo(game.WORLD_WIDTH / 2, 0); ctx.lineTo(game.WORLD_WIDTH / 2, game.WORLD_HEIGHT);
  }
  ctx.stroke();
  ctx.setLineDash([]);
}

// (#326) Who won, in words (the side's colour named): "The red won!", or a draw
export function battleWinnerText() {
  return battle.winner === 'green' || battle.winner === 'red' ? t('battle.wins', { color: t(`color.${GAME_CONFIG.factionColorNames[sides.battle[battle.winner]]}`) }) : t('battle.drawWins');
}

export function drawBattleResult() {
  if (battle.phase !== 'result') return;
  ctx.save();
  ctx.scale(screenPixelRatio, screenPixelRatio);
  const cx = canvas.width / screenPixelRatio / 2, cy = canvas.height / screenPixelRatio / 2;
  ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(cx - 160, cy - 40, 320, 80);
  ctx.fillStyle = battle.winner === 'green' || battle.winner === 'red' ? sides.battle[battle.winner] : '#ecf0f1'; // (its colour, #326)
  ctx.font = 'bold 26px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(battleWinnerText(), cx, cy + 9);
  ctx.restore();
}
