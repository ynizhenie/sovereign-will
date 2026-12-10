// Blood, arrows, flames and the target mark

import { GAME_CONFIG, getDefinition } from '../../../content/configs/index.js';
import { drawIcon } from '../../../ui/index.js';
import { forEachInRect, game } from '../../../engine/world/index.js';
import { animationTick, ctx, getViewRect, getViewScale } from '../../../engine/platform/index.js';
import { bloodAlpha, bodyBloodAlpha } from './combat.rules.js';
import { corpseHasWorms } from '../../economy/fishing/index.js';
import { tileVariantHash } from '../../world/index.js';
import { drawFigure, unitKin, drawThingPicture } from '../../colony/settlers/index.js';
import { getEnemyColor, getSettlerColor } from '../../factions/index.js';

// Blood on the blade of the held item, fading (see bleed). A bare hand has no blade to bleed on: bleed gives
// whoever struck in melee weapon blood, and with nothing drawn at the grip it hung in the air in front of it
export function drawWeaponBlood(unit, weapon = unit.weapon) {
  const alpha = bloodAlpha(unit.weaponBloodAge);
  const blade = !!(weapon && weapon !== 'fist') || !!(unit.tool && unit.tool !== 'none');
  if (alpha <= 0 || !blade) return;
  ctx.fillStyle = `rgba(120, 0, 0, ${0.85 * alpha})`;
  ctx.fillRect(14, -2, 7, 4);
}

// Blood on a hurt unit's body: a few blotches at spots fixed per unit; stays while badly wounded
export function drawBodyBlood(unit, radius) {
  const alpha = bodyBloodAlpha(unit);
  if (alpha <= 0) return;
  ctx.fillStyle = `rgba(110, 0, 0, ${0.8 * alpha})`;
  const h = tileVariantHash(Math.round(unit.id || unit.maxHp || 1), 7);
  for (let i = 0; i < 3; i++) {
    const a = ((h >>> (i * 5)) % 360) * Math.PI / 180, d = radius * 0.45;
    ctx.beginPath(); ctx.arc(unit.x + Math.cos(a) * d, unit.y + Math.sin(a) * d, 2.2 + i * 0.6, 0, Math.PI * 2); ctx.fill();
  }
}

// (#326) The fletching in its side's colour: the colony's, or the enemy's
const fletching = fromEnemy => (fromEnemy ? getEnemyColor(null) : getSettlerColor(null));

// An arrow in flight: a shaft along its way, a grey head, the fletching in its side's colour
export function drawArrow(proj) {
  ctx.save();
  ctx.translate(proj.x, proj.y);
  ctx.rotate(Math.atan2(proj.vy, proj.vx));
  ctx.fillStyle = '#8e5a2b'; ctx.fillRect(-9, -0.75, 13, 1.5);
  ctx.fillStyle = '#bdc3c7'; ctx.beginPath(); ctx.moveTo(7, 0); ctx.lineTo(3, -2.5); ctx.lineTo(3, 2.5); ctx.closePath(); ctx.fill();
  ctx.fillStyle = fletching(proj.fromEnemy);
  ctx.beginPath(); ctx.moveTo(-9, 0); ctx.lineTo(-12, -2.5); ctx.lineTo(-7, 0); ctx.lineTo(-12, 2.5); ctx.closePath(); ctx.fill();
  ctx.restore();
}

// (#326) A crossbow bolt in flight: a short, thick shaft, a steel head on a ferrule, the fletching in its
// side's colour
export function drawBolt(proj) {
  ctx.save();
  ctx.translate(proj.x, proj.y);
  ctx.rotate(Math.atan2(proj.vy, proj.vx));
  ctx.fillStyle = '#6d4520'; ctx.fillRect(-7, -1, 10, 2);
  ctx.fillStyle = '#cfd8dc'; ctx.fillRect(3, -1.1, 2.2, 2.2);
  ctx.fillStyle = '#95a5a6'; ctx.beginPath(); ctx.moveTo(9, 0); ctx.lineTo(5, -3); ctx.lineTo(5, 3); ctx.closePath(); ctx.fill();
  ctx.fillStyle = fletching(proj.fromEnemy);
  ctx.beginPath(); ctx.moveTo(-7, 0); ctx.lineTo(-10, -2.8); ctx.lineTo(-5, 0); ctx.lineTo(-10, 2.8); ctx.closePath(); ctx.fill();
  ctx.restore();
}

// Flames licking up a burning unit
export function drawBurning(x, y, r) {
  const flicker = Math.sin(animationTick(game.pathTick) * 0.5) * 2;
  ctx.fillStyle = 'rgba(230, 126, 34, 0.85)';
  ctx.beginPath(); ctx.moveTo(x - r * 0.6, y); ctx.quadraticCurveTo(x, y - r * 1.6 - flicker, x + r * 0.6, y); ctx.fill();
  ctx.fillStyle = 'rgba(241, 196, 15, 0.9)';
  ctx.beginPath(); ctx.moveTo(x - r * 0.3, y); ctx.quadraticCurveTo(x, y - r - flicker, x + r * 0.3, y); ctx.fill();
}

// Enemy the player marked as a priority target: a red reticle
export function drawTargetMark(en) {
  const r = en.radius + 6;
  ctx.strokeStyle = en.unreachableOrderBlocked ? '#7f8c8d' : en.raftRequired ? '#3498db' : '#ff5c5c'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(en.x, en.y, r, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(en.x - r - 4, en.y); ctx.lineTo(en.x - r + 3, en.y);
  ctx.moveTo(en.x + r - 3, en.y); ctx.lineTo(en.x + r + 4, en.y);
  ctx.moveTo(en.x, en.y - r - 4); ctx.lineTo(en.x, en.y - r + 3);
  ctx.moveTo(en.x, en.y + r - 3); ctx.lineTo(en.x, en.y + r + 4);
  ctx.stroke();
}

// What's drawn many times a frame and the same each time (a splat of blood, an arrow that stopped) painted once into a
// small picture for each zoom step and laid with one call (a battle on a Mi Pad 4: blood and stuck arrows were an
// eighth of the frame, shapes filled one by one). box: [x0, y0, w, h] in world units round the thing's point
/** @type {Map<string, { canvas: HTMLCanvasElement, box: number[] }>} */
const sprites = new Map();
/** @param {string} name @param {number[]} box @param {(g: CanvasRenderingContext2D) => void} paint */
function sprite(name, box, paint) {
  const scale = 2 ** (Math.ceil(Math.log2(getViewScale()) * 2) / 2), key = `${name}|${scale}`;
  let sp = sprites.get(key);
  if (!sp) {
    if (sprites.size > 64) sprites.clear();
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.ceil(box[2] * scale)); canvas.height = Math.max(1, Math.ceil(box[3] * scale));
    const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
    g.setTransform(scale, 0, 0, scale, -box[0] * scale, -box[1] * scale);
    paint(g);
    sprites.set(key, (sp = { canvas, box }));
  }
  return sp;
}

// Blood on the ground, and footprints out of blood or dung
const SPLAT_R = 16; // (a splat's picture is painted this big and laid at its own size)
const splatOf = color => sprite(`splat|${color}`, [-SPLAT_R * 1.3, -SPLAT_R, SPLAT_R * 2.6, SPLAT_R * 2], g => {
  g.fillStyle = color === 'dung' ? 'rgb(92, 64, 26)' : 'rgb(100, 0, 0)';
  g.beginPath(); g.ellipse(0, 0, SPLAT_R * 1.3, SPLAT_R, 0, 0, Math.PI * 2); g.fill();
});
export function drawBloodOnGround() {
  const v = getViewRect(30);
  const blood = splatOf('blood').canvas, dung = splatOf('dung').canvas;
  forEachInRect(game.bloodSplats, v.x0, v.y0, v.x1, v.y1, b => {
    ctx.globalAlpha = 0.55 * bloodAlpha(b.age);
    ctx.drawImage(b.color === 'dung' ? dung : blood, b.x - b.r * 1.3, b.y - b.r, b.r * 2.6, b.r * 2);
  });
  ctx.globalAlpha = 1;
}

// Worms on a corpse (a fisher's bait, see corpseHasWorms): a few pink ones crawling over it, each its own way,
// its body a wave that runs from tail to head as it inches along and its head now and then lifted. Its phase
// comes of where the corpse lies, so no two of them wriggle in step
const WORM_SPOTS = [[-5, 4, 1], [3, 6, -1], [5, -3, 1]]; // (where on the body, and which way it crawls)
function drawWorms(c) {
  const t = animationTick(game.pathTick) / 60, seed = c.x * 0.37 + c.y * 0.61;
  ctx.save();
  ctx.strokeStyle = '#e91e63'; ctx.lineWidth = 1.5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  WORM_SPOTS.forEach(([wx, wy, way], i) => {
    const ph = t * 2.5 + seed + i * 2.1;
    const x = c.x + wx + Math.sin(t * 0.45 + i * 1.7) * 2.2, y = c.y + wy + Math.cos(t * 0.33 + i * 0.9) * 0.9;
    ctx.beginPath();
    for (let k = 0; k <= 5; k++) {
      const px = x + (k - 2.5) * 1.2 * way;
      const py = y + Math.sin(ph - k * 1.5) * (0.7 + k * 0.22) - (k === 5 ? 1.1 + Math.sin(ph) * 0.6 : 0);
      if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();
  });
  ctx.restore();
}

function drawBoarSkeleton(corpse) {
  const scale = Math.min(corpse.radius || 11, 16) / 14;
  ctx.save();
  ctx.translate(corpse.x, corpse.y);
  ctx.scale(corpse.faceX < 0 ? -scale : scale, scale);
  ctx.strokeStyle = '#d4c9a7';
  ctx.fillStyle = '#d4c9a7';
  ctx.lineWidth = 1.8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-11, 0); ctx.lineTo(9, 0);
  for (const x of [-7, -3, 1, 5]) {
    ctx.moveTo(x, 0);
    ctx.quadraticCurveTo(x - 1, 4, x + 1, 7);
    ctx.quadraticCurveTo(x + 4, 4, x + 3, 0);
  }
  ctx.moveTo(-7, 4); ctx.lineTo(-10, 10); ctx.lineTo(-13, 11);
  ctx.moveTo(5, 4); ctx.lineTo(8, 10); ctx.lineTo(11, 11);
  ctx.moveTo(-6, -2); ctx.lineTo(-9, -8); ctx.lineTo(-12, -9);
  ctx.moveTo(6, -2); ctx.lineTo(9, -8); ctx.lineTo(12, -9);
  ctx.moveTo(-11, 0); ctx.quadraticCurveTo(-15, -3, -14, -6);
  ctx.stroke();
  ctx.beginPath(); ctx.ellipse(11, -1, 5, 3.8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#49443a';
  ctx.beginPath(); ctx.arc(10, -2, 1.2, 0, Math.PI * 2); ctx.arc(14, -2, 1.2, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(15, 1, 1.8, 1.2, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// Corpses: grey, fading out over their last 10 seconds; worms on them
export function drawCorpses() {
  const v = getViewRect(40);
  forEachInRect(game.corpses, v.x0, v.y0, v.x1, v.y1, c => {
    const left = GAME_CONFIG.corpses.seconds - c.age;
    ctx.globalAlpha = Math.max(0, Math.min(1, left / 10)) * 0.9;
    if (game.plagueMode && c.plagueInReviveRange) drawPlagueCorpseHighlight(c);
    // a figure lying on its side, crosses for its eyes (#251), its skin grey and its clothes its side's colour
    // gone dull (#326: all of it was grey); a pet's own body
    const grey = c.side === 'enemy' ? '#6e6e6e' : '#8a8a8a';
    const cloth = dull(c.side === 'enemy' ? getEnemyColor(null) : getSettlerColor(null)), kin = unitKin(c);
    // (#425: a picture kept till it changes, laid as faded as it is now; it was drawn from scratch every frame)
    drawThingPicture(c, `corpse|${c.boarSkeleton ? 'boar' : ''}|${c.pet || ''}|${kin}|${cloth}|${c.armor || ''}|${Math.min(c.radius, 16)}`, () => {
      if (c.boarSkeleton) drawBoarSkeleton(c);
      else if (c.pet) drawPetCorpse(c, grey);
      else drawFigure(c, { x: c.x, y: c.y, r: Math.min(c.radius, 16), body: cloth, skin: '#9a9a9a', horns: kin === 'demons', lying: true, dead: true, armor: c.armor || null });
    });
    if (!game.plagueMode && !c.boarSkeleton && corpseHasWorms(c)) drawWorms(c);
    // (#404) the weapon it will rise with, lying by it
    else if (game.plagueMode && c.weapon && c.weapon !== 'fist' && !c.pet) {
      const def = getDefinition('weapons', c.weapon);
      if (def) drawIcon(ctx, def.icon, c.x + Math.min(c.radius, 16) * 0.9, c.y + 4, 13);
    }
    ctx.globalAlpha = 1;
  });
}

function drawPlagueCorpseHighlight(corpse) {
  const planned = corpse.plagueWillRaise;
  const pulse = 0.78 + Math.sin(animationTick(game.pathTick) * 0.12) * 0.12;
  const color = planned ? [241, 196, 15] : [187, 143, 206];
  ctx.save();
  ctx.translate(corpse.x, corpse.y + Math.min(corpse.radius, 16) * 0.65);
  ctx.scale(1.35, 0.72);
  const glow = ctx.createRadialGradient(0, 0, 3, 0, 0, 19);
  glow.addColorStop(0, `rgba(${color.join(',')}, ${planned ? 0.32 : 0.2})`);
  glow.addColorStop(1, `rgba(${color.join(',')}, 0)`);
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, 19, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = `rgba(${color.join(',')}, ${pulse})`;
  ctx.lineWidth = planned ? 2 : 1.3;
  ctx.beginPath();
  ctx.ellipse(0, 0, 13, 8, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

// A colour (#rrggbb) gone dull: half way to grey, a little darker
function dull(hex) {
  const n = parseInt(String(hex).slice(1, 7), 16);
  if (Number.isNaN(n)) return '#7a7a7a';
  const mix = c => Math.round((c * 0.5 + 0x7a * 0.5) * 0.85).toString(16).padStart(2, '0');
  return `#${mix(n >> 16)}${mix((n >> 8) & 255)}${mix(n & 255)}`;
}

// A dead dog or hellhound: on its side, its legs out stiff, its head down on the ground, its tail limp
function drawPetCorpse(c, grey) {
  const k = Math.min(c.radius, 14) / 10;
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.scale(k, k);
  ctx.fillStyle = grey; ctx.strokeStyle = '#5f5f5f'; ctx.lineWidth = 1;
  // the tail
  ctx.strokeStyle = grey; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-9, 0); ctx.quadraticCurveTo(-13, 3, -14.5, 7); ctx.stroke();
  // the legs, sticking out
  ctx.strokeStyle = '#6f6f6f'; ctx.lineWidth = 2;
  for (const [lx, ly] of [[-6, 7], [-2, 8], [3, 7], [7, 8]]) { ctx.beginPath(); ctx.moveTo(lx, 2); ctx.lineTo(lx + 1, ly); ctx.stroke(); }
  // the body and the head, its snout on the ground
  ctx.fillStyle = grey; ctx.strokeStyle = '#5f5f5f'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.ellipse(0, 0, 10, 4.5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  if (c.pet === 'beast') { // a hellhound's ridge of spikes
    ctx.fillStyle = '#5f5f5f';
    for (let sx = -7; sx <= 2; sx += 3) { ctx.beginPath(); ctx.moveTo(sx - 1, -4); ctx.lineTo(sx + 0.5, -7); ctx.lineTo(sx + 1.5, -4); ctx.closePath(); ctx.fill(); }
  }
  ctx.fillStyle = grey;
  ctx.beginPath(); ctx.ellipse(9, 2.5, 4.5, 3.5, 0.35, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(12.5, 4, 2.5, 1.8, 0.2, 0, Math.PI * 2); ctx.fill();
  // an ear, and an eye crossed out
  ctx.fillStyle = '#6f6f6f'; ctx.beginPath(); ctx.ellipse(7, 0.5, 1.6, 3, 0.5, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#4f4f4f'; ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.moveTo(8.5, 1); ctx.lineTo(10.5, 3); ctx.moveTo(10.5, 1); ctx.lineTo(8.5, 3); ctx.stroke();
  ctx.restore();
}

// (#326) An arrow that stopped: its shaft and fletching out of what it hit, a short stub; fading as it goes.
// A bolt: its thicker shaft and fletching. Each a picture (see sprite), laid turned the way it flew
/** @param {CanvasRenderingContext2D} g @param {string} feather */
function paintStuckArrow(g, feather) {
  g.fillStyle = '#8e5a2b'; g.fillRect(-9, -0.75, 9, 1.5);
  g.fillStyle = feather;
  g.beginPath(); g.moveTo(-9, 0); g.lineTo(-12, -2.5); g.lineTo(-7, 0); g.lineTo(-12, 2.5); g.closePath(); g.fill();
}
/** @param {CanvasRenderingContext2D} g @param {string} feather */
function paintStuckBolt(g, feather) {
  g.fillStyle = '#6d4520'; g.fillRect(-7, -1, 7, 2);
  g.fillStyle = feather;
  g.beginPath(); g.moveTo(-7, 0); g.lineTo(-10, -2.8); g.lineTo(-5, 0); g.lineTo(-10, 2.8); g.closePath(); g.fill();
}
const fadeOf = age => Math.min(1, Math.max(0, (GAME_CONFIG.stuckArrows.seconds - age) / 4));
const STUCK_BOX = [-13, -3.5, 14, 7];
/** @type {DOMMatrix} */ let stuckView;
/** @type {HTMLCanvasElement[]} (this frame's four pictures: an arrow or a bolt, ours or theirs) */ let stuckSprites = [];
const stuckSpritesNow = () => {
  stuckSprites = [];
  for (const bolt of [false, true]) for (const fromEnemy of [false, true]) {
    const feather = fletching(fromEnemy);
    stuckSprites.push(sprite(`${bolt ? 'bolt' : 'arrow'}|${feather}`, STUCK_BOX, g => (bolt ? paintStuckBolt : paintStuckArrow)(g, feather)).canvas);
  }
};
const drawStuck = (a, x, y, alpha) => {
  if (alpha <= 0) return;
  const picture = stuckSprites[(a.bolt ? 2 : 0) + (a.fromEnemy ? 1 : 0)];
  const m = stuckView, cos = Math.cos(a.a), sin = Math.sin(a.a);
  ctx.setTransform(m.a * cos + m.c * sin, m.b * cos + m.d * sin, m.c * cos - m.a * sin, m.d * cos - m.b * sin, m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f);
  ctx.globalAlpha = alpha;
  ctx.drawImage(picture, STUCK_BOX[0], STUCK_BOX[1], STUCK_BOX[2], STUCK_BOX[3]);
};

// Arrows and fireballs in flight, and those that stopped: on the ground, in the living, in corpses and dummies
export function drawProjectiles() {
  // (only what's on the screen)
  const v = getViewRect(20), seen = (x, y) => x >= v.x0 && x <= v.x1 && y >= v.y0 && y <= v.y1;
  stuckView = ctx.getTransform(); stuckSpritesNow();
  for (const a of game.stuckArrows) if (seen(a.x, a.y)) drawStuck(a, a.x, a.y, fadeOf(a.age));
  for (const list of [game.settlers, game.enemies]) for (const u of list) if (u.stuck && seen(u.x, u.y)) for (const a of u.stuck) drawStuck(a, u.x + a.x, u.y + a.y, fadeOf(a.age));
  for (const c of game.corpses) if (c.stuck && seen(c.x, c.y)) for (const a of c.stuck) drawStuck(a, c.x + a.x, c.y + a.y, Math.max(0, Math.min(1, (GAME_CONFIG.corpses.seconds - c.age) / 10)) * 0.9);
  for (const d of game.buildings) if (d.arrowsStuck && seen(d.x, d.y)) for (const a of d.arrowsStuck) drawStuck(a, d.x + a.x, d.y + a.y, 1);
  ctx.setTransform(stuckView); ctx.globalAlpha = 1;
  game.projectiles.forEach(proj => {
    // fireballs bigger and orange; a bolt is short and thick; everything else is an arrow, pointing where it flies
    if (proj.fire) { ctx.fillStyle = '#e67e22'; ctx.beginPath(); ctx.arc(proj.x, proj.y, 5, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#f1c40f'; }
    else if (proj.bullet) {
      ctx.save(); ctx.translate(proj.x, proj.y); ctx.rotate(Math.atan2(proj.vy, proj.vx));
      ctx.fillStyle = '#f2d16b'; ctx.fillRect(-3, -1, 6, 2); ctx.restore(); return;
    }
    else if (proj.bolt) { drawBolt(proj); return; }
    else { drawArrow(proj); return; }
    ctx.beginPath(); ctx.arc(proj.x, proj.y, 3, 0, Math.PI * 2); ctx.fill();
  });
}
