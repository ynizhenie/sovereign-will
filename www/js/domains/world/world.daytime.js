// Day and night (#257): a day of GAME_CONFIG.daytime (morning, day, evening, night), Endless only, starting
// in the morning. It darkens through the evening, is dark at night and lightens through the morning; at night
// what gives light shows through the dark: the town hall, enemy outposts, lit torches and campfires, a torch in
// someone's hand, the demons' portals, a necromancer's staff

import { GAME_CONFIG, getDefinition } from '../../content/configs/index.js';
import { TILE_SIZE, forEachInRect, game, townHall } from '../../engine/world/index.js';
import { isVisible } from './world.fog.js';
import { animationTime, canvas, ctx, getViewRect, getViewScale, glLayer, glReady, loadSetting, saveSetting, screenPixelRatio, viewOrigin } from '../../engine/platform/index.js';
import { chunkPaintTotals, chunkStats } from './world.draw.js';
import { getBuildingColor, getEnemyColor, getSettlerColor } from '../factions/index.js';

const config = () => {
  const c = GAME_CONFIG.daytime;
  const scale = game.gameMode === 'endless' && !game.plagueMode ? game.daytimeScale : 1;
  if (!Number.isFinite(scale) || scale <= 0 || scale === 1) return c;
  return { ...c, morning: c.morning * scale, day: c.day * scale, evening: c.evening * scale, night: c.night * scale };
};
const dayLength = () => { const c = config(); return c.morning + c.day + c.evening + c.night; };
let shadowsEnabled = loadSetting('shadows', 'on') !== 'off';

export const areShadowsEnabled = () => shadowsEnabled;

export function setShadowsEnabled(enabled) {
  shadowsEnabled = enabled;
  return saveSetting('shadows', enabled ? 'on' : 'off');
}

export function tickDaytime(dt) {
  if (game.gameMode !== 'endless' || !game.gameStarted) return;
  if (game.plagueMode) { const c = config(); game.dayTime = c.morning + c.day / 2; return; } // (#404: always midday)
  game.dayTime = ((game.dayTime || 0) + dt) % dayLength();
}

// (#326) a battle has a time of day too, picked in its settings and standing still: only how it looks (the dark,
// the lights, the shadows); nobody sleeps or eats by it there
const looksByTime = () => game.gameMode === 'endless' || game.gameMode === 'battle' ||
  (game.gameMode === 'editor' && !game.editorHideTimeAndWeather);

// When in a day each of a battle's times is (its middle; the evening's dusk well on)
export function timeOfPhase(phase) {
  const c = config();
  return { morning: c.morning * 0.3, day: c.morning + c.day * 0.5, evening: c.morning + c.day + c.evening * 0.7, night: c.morning + c.day + c.evening + c.night * 0.5 }[phase] ?? c.morning + c.day * 0.5;
}

// 'morning', 'day', 'evening' or 'night' (always 'day' out of Endless: what the colony does by it)
export function getDayPhase() {
  if (game.gameMode !== 'endless' && game.gameMode !== 'editor') return 'day';
  return phaseAt(game.dayTime || 0);
}

function phaseAt(t) {
  const c = config();
  if (t < c.morning) return 'morning';
  if (t < c.morning + c.day) return 'day';
  if (t < c.morning + c.day + c.evening) return 'evening';
  return 'night';
}

export function isNight() { return getDayPhase() === 'night'; }

// How far through the night it is, 0..1 (0 outside it)
export function nightProgress() {
  if (!isNight()) return 0;
  const c = config();
  return ((game.dayTime || 0) - c.morning - c.day - c.evening) / c.night;
}

// How dark it is now, 0 (day) .. darkness (night), smooth through the evening and the morning
export function getDarkness() {
  if (!looksByTime()) return 0;
  const c = config(), t = game.dayTime || 0, phase = phaseAt(t);
  if (phase === 'day') return 0;
  if (phase === 'night') return c.darkness;
  if (phase === 'morning') return c.darkness * (1 - t / c.morning);
  return c.darkness * ((t - c.morning - c.day) / c.evening);
}

// Where a necromancer's staff's stone is, in the world (Lima, 30.11: worked out through the moves its staff is drawn with,
// settlers.draw.js staffTipAt, which says it here: the world's code doesn't reach into the colony's)
/** @type {(unit: any) => { x: number, y: number }} */
let staffTip = unit => ({ x: unit.x, y: unit.y });
/** @param {(unit: any) => { x: number, y: number }} fn */
export function setStaffTip(fn) { staffTip = fn; }

// What gives light, and how far (px): [{ x, y, r, color? }]
export function getLights() {
  const c = config();
  const lights = game.plagueMode ? [] : [{ x: townHall.x, y: townHall.y, r: townHall.radius + c.hallLightTiles * TILE_SIZE }];
  for (const b of game.buildings) {
    if (!isVisible(b.x, b.y)) continue; // (an enemy camp's torches and fire in the fog lit it up at night)
    if (b.type === 'torch' && b.lit) lights.push({ x: b.x, y: b.y, r: c.torchLightTiles * TILE_SIZE });
    else if (b.type === 'campfire' && ((b.fuelLeft || 0) > 0 || (b.burning || 0) > 0)) lights.push({ x: b.x, y: b.y, r: c.campfireLightTiles * TILE_SIZE });
    else if (b.type === 'portal') lights.push({ x: b.x, y: b.y, r: c.portalLightTiles * TILE_SIZE, color: getBuildingColor(b) });
    else if ((b.type === 'tent' || b.type === 'demon_den') && getDarkness() > 0.01) lights.push({ x: b.x, y: b.y, r: c.shelterLightTiles * TILE_SIZE });
  }
  for (const t of game.enemyTents) {
    if (t.outpost && t.hp > 0 && isVisible(t.x, t.y)) lights.push({ x: t.x, y: t.y, r: c.outpostLightTiles * TILE_SIZE });
    if (t.portal && isVisible(t.x, t.y)) lights.push({ x: t.x, y: t.y, r: c.portalLightTiles * TILE_SIZE, color: getEnemyColor(null) });
  }
  const staff = u => !!(getDefinition('tools', u.tool) || {}).necromancer;
  for (const s of game.settlers) {
    if (staff(s)) lights.push({ ...staffTip(s), r: c.staffLightTiles * TILE_SIZE, color: getSettlerColor(null) });
    else if (s.torchInHand) lights.push({ x: s.x, y: s.y, r: c.handTorchTiles * TILE_SIZE });
  }
  for (const en of game.enemies) {
    if (!isVisible(en.x, en.y)) continue; // (#326: its torch isn't seen in the fog)
    if (en.enemyKey === 'undead_necromancer') lights.push({ ...staffTip(en), r: c.staffLightTiles * TILE_SIZE, color: getEnemyColor(en) });
    else if (en.torch) lights.push({ x: en.x, y: en.y, r: c.handTorchTiles * TILE_SIZE });
  }
  return lights;
}

// The low sun's colour over the map: orange through the evening (most in its middle, gone by night), a paler gold through
// the morning
// With the graphics card's canvas under this one, this one is clear where the ground and the kept nature show, and soft
// light over a clear pixel is the colour itself: the card's ground and trees came out washed in flat orange, and a tree by
// a unit, drawn again on this canvas over its kept picture, in the real soft light, richer and greener than those round it
// (Lima, 23.11, 6). Then the tint is a sheet over both canvases, softly lit by the page (CSS mix-blend-mode, the same sum)
/** @type {HTMLElement | null} */
let tintSheet = null;
let tintShown = '';
/** @param {string} color */
function showTintSheet(color) {
  if (color === tintShown) return;
  tintShown = color;
  if (!tintSheet && color) {
    tintSheet = document.createElement('div');
    tintSheet.id = 'dusk-tint';
    canvas.after(tintSheet);
  }
  if (tintSheet) { tintSheet.style.background = color; tintSheet.hidden = !color; }
}
function drawDuskTint() {
  let color = '';
  const c = config(), t = game.dayTime || 0, phase = phaseAt(t);
  if (looksByTime() && (phase === 'evening' || phase === 'morning')) {
    const p = phase === 'morning' ? t / c.morning : (t - c.morning - c.day) / c.evening;
    const strength = Math.sin(Math.max(0, Math.min(1, p)) * Math.PI);
    color = phase === 'evening' ? `rgba(255, 138, 48, ${(0.34 * strength).toFixed(3)})` : `rgba(255, 205, 130, ${(0.22 * strength).toFixed(3)})`;
  }
  if (glReady()) { showTintSheet(color); return; }
  showTintSheet('');
  if (!color) return;
  ctx.save();
  ctx.globalCompositeOperation = 'soft-light';
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.restore();
}

// The dark over the map (after the world, before the screen's own marks): a sheet of night with the lights
// cut out of it, soft at their edges. (#322) A third of the screen's size, laid over it stretched: its edges
// are all soft anyway, and a phone filled the whole screen twice over for it every frame
const SHEET_SCALE = 1 / 3;
const WARM_LIGHT = '#ffb060'; // (firelight)
/** @type {HTMLCanvasElement | null} */
let sheet = null;
/** @type {HTMLCanvasElement | null} */
let glowSheet = null;
/** @type {HTMLCanvasElement | null} */
let fireflyGlow = null;
export function drawDarkness() {
  drawDuskTint();
  const dark = getDarkness();
  if (dark <= 0.01) return;
  if (!sheet) sheet = document.createElement('canvas');
  const sw = Math.max(1, Math.ceil(canvas.width * SHEET_SCALE)), sh = Math.max(1, Math.ceil(canvas.height * SHEET_SCALE));
  if (sheet.width !== sw || sheet.height !== sh) { sheet.width = sw; sheet.height = sh; }
  const g = sheet.getContext('2d');
  if (!g) return;
  g.globalCompositeOperation = 'source-over';
  g.clearRect(0, 0, sheet.width, sheet.height);
  g.fillStyle = `rgba(8, 12, 35, ${dark})`;
  g.fillRect(0, 0, sheet.width, sheet.height);
  g.globalCompositeOperation = 'destination-out';
  const viewScale = getViewScale(), origin = viewOrigin(viewScale);
  const sx = sheet.width / canvas.width, sy = sheet.height / canvas.height;
  const scale = viewScale * SHEET_SCALE, lights = getLights();
  const flicker = 1 + Math.sin(animationTime() * 1000 / 120) * 0.02;
  for (const light of lights) {
    if (light.color) continue;
    const x = (origin.x + light.x * viewScale) * sx, y = (origin.y + light.y * viewScale) * sy;
    const r = light.r * scale * flicker;
    if (x < -r || y < -r || x > sheet.width + r || y > sheet.height + r) continue;
    const grad = g.createRadialGradient(x, y, r * 0.5, x, y, r); // (clear inside half its reach, soft beyond)
    grad.addColorStop(0, 'rgba(0, 0, 0, 1)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    g.fillStyle = grad;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  ctx.save(); ctx.imageSmoothingEnabled = true;
  ctx.drawImage(sheet, 0, 0, canvas.width, canvas.height);
  // (a fire's or a window's light is warm: where the dark is cut away the ground and those in it take a little of its colour,
  // more the darker the night; a light with a colour of its own glows in that, as before. Painted on the same 1/3-scale
  // sheet as the darkness so soft glows cost a ninth of the pixels on weak devices)
  const warm = dark / (config().darkness || 1);
  if (!glowSheet) glowSheet = document.createElement('canvas');
  if (glowSheet.width !== sw || glowSheet.height !== sh) { glowSheet.width = sw; glowSheet.height = sh; }
  const gg = glowSheet.getContext('2d');
  if (gg) {
    gg.globalCompositeOperation = 'source-over';
    gg.clearRect(0, 0, sw, sh);
    gg.globalCompositeOperation = 'screen';
    let hasGlow = false;
    for (const light of lights) {
      const match = /^#([\da-f]{6})$/i.exec(light.color || WARM_LIGHT);
      if (!match) continue;
      const x = (origin.x + light.x * viewScale) * sx, y = (origin.y + light.y * viewScale) * sy;
      const r = light.r * scale * flicker;
      if (x < -r || y < -r || x > sw + r || y > sh + r) continue;
      const value = Number.parseInt(match[1], 16);
      const color = `${value >> 16}, ${(value >> 8) & 255}, ${value & 255}`;
      const glow = gg.createRadialGradient(x, y, 0, x, y, r);
      const strength = light.color ? 1 : warm;
      glow.addColorStop(0, `rgba(${color}, ${0.24 * strength})`);
      glow.addColorStop(0.55, `rgba(${color}, ${0.12 * strength})`);
      glow.addColorStop(1, `rgba(${color}, 0)`);
      gg.fillStyle = glow;
      gg.beginPath(); gg.arc(x, y, r, 0, Math.PI * 2); gg.fill();
      hasGlow = true;
    }
    if (hasGlow) {
      ctx.globalCompositeOperation = 'screen';
      ctx.drawImage(glowSheet, 0, 0, canvas.width, canvas.height);
    }
  }
  ctx.restore();
}

export function drawFireflies() {
  if (!looksByTime()) return;
  const phase = getDayPhase();
  const scale = getViewScale();
  if ((phase !== 'evening' && phase !== 'night') || scale < 0.25) return;
  if (!fireflyGlow && typeof document !== 'undefined') {
    fireflyGlow = document.createElement('canvas');
    fireflyGlow.width = fireflyGlow.height = 16;
    const fg = /** @type {CanvasRenderingContext2D} */ (fireflyGlow.getContext('2d'));
    if (fg) {
      const glow = fg.createRadialGradient(8, 8, 0, 8, 8, 8);
      glow.addColorStop(0, 'rgba(220, 255, 145, 0.8)');
      glow.addColorStop(1, 'rgba(220, 255, 145, 0)');
      fg.fillStyle = glow;
      fg.fillRect(0, 0, 16, 16);
    }
  }
  const view = getViewRect(TILE_SIZE), origin = viewOrigin(scale);
  const seconds = animationTime();
  const dusk = Math.min(1, getDarkness() / (config().darkness || 1));
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.fillStyle = '#efffa7';
  forEachInRect(game.grassList, view.x0, view.y0, view.x1, view.y1, grass => {
    if (!isVisible(grass.x, grass.y)) return;
    const gx = Math.floor(grass.x / TILE_SIZE), gy = Math.floor(grass.y / TILE_SIZE);
    const seed = (Math.imul(gx + 1, 374761393) ^ Math.imul(gy + 1, 668265263)) >>> 0;
    if ((seed & 15) !== 0) return;
    const seedPhase = (seed >>> 8) * 0.0001;
    for (let i = 0; i < 2; i++) {
      const angle = seconds * 1.4 + seedPhase + i * Math.PI;
      const x = grass.x + Math.cos(angle) * 9;
      const y = grass.y - 12 + Math.sin(angle * 1.35) * 5;
      const sx = origin.x + x * scale;
      const sy = origin.y + y * scale;
      const pulse = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(seconds * 3 + seedPhase + i));
      ctx.globalAlpha = pulse * (0.3 + 0.7 * dusk);
      if (fireflyGlow) ctx.drawImage(fireflyGlow, sx - 8, sy - 8);
      ctx.beginPath(); ctx.arc(sx, sy, 1.3, 0, Math.PI * 2); ctx.fill();
    }
  });
  ctx.restore();
}

// (#307) the sun: shadows fall away from it, long in the morning (to the west, the sun in the east) and the
// evening (to the east), short at midday (straight down the screen), and faint at night (the moon). dx/dy:
// how far a shadow falls for each unit of a thing's height; alpha: how dark it is. Out of Endless (and a battle):
// an afternoon
export function getSun() {
  const c = config(), light = c.morning + c.day + c.evening;
  const t = looksByTime() ? (game.dayTime || 0) : c.morning + c.day * 0.7;
  if (t >= light) return { dx: 0.15, dy: 0.4, alpha: 0.08 };
  const x = (t / light - 0.5) * 2, len = 0.55 + Math.abs(x) * 1.7;
  return { dx: x * len, dy: 0.45, alpha: 0.24 - Math.abs(x) * 0.07 };
}

export const MIN_SHADOW_ALPHA = 0.1;

// ---- Shadows
//
// A frame's shadows all go into one picture at half the screen's size, black wherever there's a shadow, and that
// picture is laid on the ground once, as dark as the sun makes shadows: where shadows meet it's no darker than one,
// and everything standing on the ground is drawn after it, over it. What goes into it:
// - what stands still (rocks, trees, bushes, grass, stones): from pictures of the ground's pieces, painted again only
//   when something in a piece changes or the sun has moved on a step (see drawShadowChunks)
// - the figures: worked out as the picture is made (drawShadowLayer's drawNow)
// - the rest (buildings, walls and doors, animals, piles): their art draws its shadow as it always has, and that
//   shadow's shape is kept where it is in the world and put into the next frame's picture (a frame late: they
//   hardly move in a frame)
// It used to be a picture per shadow, each taken out of the shadows already drawn and laid down by itself: a few
// copies of a picture between canvases for every shadow, which was most of what a frame cost
// (#425: half the screen's CSS pixels, so on a dense screen a quarter of its canvas: as soft as on an ordinary one, and a
// phone blending it and handing it to the graphics card does a quarter of the pixels it did)
const shadowScale = () => 0.5 / Math.max(1, screenPixelRatio);
// sig: what the shadow is (its shape and place, as a number from who cast it, see drawShadowPath): the picture's key is made of them,
// so a shadow that moved or changed shape while nothing else did (the hall moved or of another faction in the editor, whose clock
// stands still: Lima) makes it again. 0: not told
/** @typedef {{ path: Path2D, at: DOMMatrix, alpha: number, filter: string, sig: number }} KeptShadow */
// (a caught shadow's path is the same object till its picture is painted again: a number of its own for it)
/** @type {WeakMap<Path2D, number>} */
const pathSigs = new WeakMap();
let nextPathSig = 1;
/** @param {Path2D} path */
const pathSig = path => { let sig = pathSigs.get(path); if (!sig) pathSigs.set(path, (sig = nextPathSig++)); return sig; };
/** @type {{ canvas: HTMLCanvasElement, g: CanvasRenderingContext2D } | null} */
let shadowLayer = null;
/** @type {KeptShadow[]} */
let keptShadows = [], lastShadows = [];
// the shadows of what moves on its own (a boar, a pet, a raft) kept from a frame for the next one's, but filled straight on
// it, not into the picture: in the picture they moved only when it was made again, twice a second (Lima: "the shadows jerk")
/** @type {KeptShadow[]} */
let movingShadows = [], lastMoving = [];
// the frame's world transform and its inverse while its shadows are kept (null: they aren't)
/** @type {DOMMatrix | null} */
let worldInverse = null;
// (#425) the figures' shadows filled straight on the frame (they move every frame; the picture is kept a few)
let fillingFrame = false;
// (#425) the shadows a kept picture's drawing casts (a building's, settlers.pictures.js), caught as it's painted, in the
// world where they fall (inverse: from the picture to the world), and cast again each frame from there
/** @typedef {{ path: Path2D, at: DOMMatrix, share: number, filter: string }} CaughtShadow */
/** @type {{ inverse: DOMMatrix, list: CaughtShadow[] } | null} */
let catching = null;
/** @param {DOMMatrix} inverse */
export function catchShadows(inverse) { catching = { inverse, list: [] }; }
/** @returns {CaughtShadow[]} */
export function caughtShadows() { const list = catching ? catching.list : []; catching = null; return list; }
// (as the sun is now: share is of the sun's darkness then)
/** @param {CaughtShadow[]} list */
export function castCaught(list) {
  if (!worldInverse || !shadowsEnabled || !list.length) return;
  const sun = getSun();
  for (const s of list) {
    const alpha = s.share * sun.alpha;
    if (alpha >= MIN_SHADOW_ALPHA) keptShadows.push({ path: s.path, at: s.at, alpha, filter: s.filter, sig: pathSig(s.path) });
  }
}
// (#425) the picture is made again only when the view moved (it's in the screen's pixels), a building's shadow came or
// went, the sun moved on a twentieth, or else every REMAKE_STEPS game steps (a tree felled, a bush grown: the still
// things' pieces are painted again as it's made): on a phone making it and handing it to the graphics card every frame
// was a third of the frame (Mi Pad 4: 32 fps with shadows, 42 without), and twelve times a second still most of that
const REMAKE_STEPS = 30;
let layerFor = { key: '', pose: -1 };

// The frame begins: c's transform is the world's now (the camera's); the shadows drawn in the world from here to
// endShadowFrame are kept for the next frame's picture
export function beginShadowFrame(c = ctx) {
  lastShadows = keptShadows; keptShadows = [];
  lastMoving = movingShadows; movingShadows = [];
  worldInverse = shadowsEnabled && typeof document !== 'undefined' ? c.getTransform().inverse() : null;
}

export function endShadowFrame() { worldInverse = null; }

// (from the screen to the shadows' picture, half its size: a shadow is soft)
const toLayer = () => { const s = shadowScale(); return new DOMMatrix([s, 0, 0, s, 0, 0]); };

/** @param {CanvasRenderingContext2D} g @param {DOMMatrix} transform @param {{ path: Path2D, alpha: number, filter: string }} shape @param {number} sunAlpha */
function fillShadow(g, transform, shape, sunAlpha) {
  g.save();
  g.setTransform(transform);
  g.globalAlpha = Math.min(1, shape.alpha / sunAlpha);
  g.filter = shape.filter;
  g.fillStyle = '#000';
  g.fill(shape.path);
  g.restore();
}

// This frame's shadows laid on the ground (with c's transform the world's): drawStill(g) lays the still things' pictures
// into the shadows' picture g (which has the world's transform), drawNow() draws the figures' shadows
/** @param {(g: CanvasRenderingContext2D) => void} drawStill @param {() => void} drawNow */
// (after the still things changed, the picture is made again only while visible shadow pieces still need painting,
// instead of blindly repainting and re-uploading for 30 frames on every stick or grass pickup anywhere on the map)
let stillSeen = -1, settleLeft = 0;
/** @param {(g: CanvasRenderingContext2D) => void} drawStill @param {() => void} drawNow @param {CanvasRenderingContext2D} [c] @param {() => number} [stillVersion] */
export function drawShadowLayer(drawStill, drawNow, c = ctx, stillVersion) {
  if (!shadowsEnabled || typeof document === 'undefined') return;
  const sun = getSun();
  if (sun.alpha * c.globalAlpha < MIN_SHADOW_ALPHA) return;
  const SHADOW_SCALE = shadowScale();
  const width = Math.max(1, Math.ceil(c.canvas.width * SHADOW_SCALE)), height = Math.max(1, Math.ceil(c.canvas.height * SHADOW_SCALE));
  if (!shadowLayer) {
    const canvas = document.createElement('canvas'), g = canvas.getContext('2d');
    if (!g) return;
    shadowLayer = { canvas, g };
  }
  const { canvas: layer, g } = shadowLayer;
  const m = c.getTransform(), pose = Math.floor(game.pathTick / REMAKE_STEPS);
  let shapes = 0;
  for (const s of lastShadows) if (s.sig) shapes = (Math.imul(shapes, 31) + s.sig + Math.round(s.at.e * 4) * 7 + Math.round(s.at.f * 4) * 13) | 0;
  const key = `${width}x${height}|${m.a},${m.b},${m.c},${m.d},${m.e},${m.f}|${lastShadows.length}|${shapes}|${Math.round(sun.dx * 20)},${Math.round(sun.dy * 20)}`;
  const version = stillVersion ? stillVersion() : 0;
  if (version !== stillSeen) { stillSeen = version; settleLeft = 1; }
  const remade = c !== ctx || key !== layerFor.key || pose !== layerFor.pose || settleLeft > 0;
  if (settleLeft > 0) settleLeft--;
  if (remade) {
    layerFor = { key, pose };
    if (layer.width !== width || layer.height !== height) { layer.width = width; layer.height = height; }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.filter = 'none';
    g.clearRect(0, 0, width, height);
    g.fillStyle = '#000';
    const world = toLayer().multiply(m);
    g.setTransform(world);
    const paintsBefore = chunkPaintTotals().count;
    drawStill(g);
    if (chunkStats().pending > 0 || chunkPaintTotals().count > paintsBefore) settleLeft = Math.max(settleLeft, 1);
    for (const shadow of lastShadows) fillShadow(g, world.multiply(shadow.at), shadow, sun.alpha);
  }
  // (with the ground on the graphics card's canvas the shadows lie there too, on the ground and under what stands on it;
  // handed over again only when it was made again)
  if (c === ctx && glReady()) glLayer(layer, width / SHADOW_SCALE, height / SHADOW_SCALE, sun.alpha, remade);
  else {
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = sun.alpha;
    c.filter = 'none';
    c.imageSmoothingEnabled = true;
    c.drawImage(layer, 0, 0, width, height, 0, 0, width / SHADOW_SCALE, height / SHADOW_SCALE);
    c.restore();
  }
  // what moves on its own where it was the frame before, and the figures' shadows where they are this frame, over the
  // ground's (a little darker where one falls on a tree's)
  for (const shadow of lastMoving) {
    c.save();
    c.setTransform(m.multiply(shadow.at));
    c.globalAlpha = Math.min(1, shadow.alpha);
    c.filter = shadow.filter;
    c.fillStyle = '#000';
    c.fill(shadow.path);
    c.restore();
  }
  fillingFrame = true;
  try { drawNow(); } finally { fillingFrame = false; }
}

// A shadow of the shape path (with c's transform) as dark as alpha. In the world it goes into the frame's shadows (see
// above); anywhere else (a thing's picture, a portrait) it's filled where it is
// moving: of a thing that moves on its own (see movingShadows); sig: a number for its shape and place (see KeptShadow)
/** @param {CanvasRenderingContext2D} c @param {Path2D} path @param {number} alpha @param {boolean} [moving] @param {number} [sig] */
export function drawShadowPath(c, path, alpha, moving = false, sig = 0) {
  if (catching) {
    catching.list.push({ path, at: catching.inverse.multiply(c.getTransform()), share: alpha * c.globalAlpha / Math.max(1e-6, getSun().alpha), filter: c.filter });
    return;
  }
  if (!shadowsEnabled || alpha * c.globalAlpha < MIN_SHADOW_ALPHA) return;
  if (fillingFrame) {
    c.save();
    c.fillStyle = `rgba(0, 0, 0, ${alpha * c.globalAlpha})`;
    c.fill(path);
    c.restore();
    return;
  }
  if (c === ctx && worldInverse) {
    (moving ? movingShadows : keptShadows).push({ path, at: worldInverse.multiply(c.getTransform()), alpha: alpha * c.globalAlpha, filter: c.filter, sig });
    return;
  }
  c.save();
  c.fillStyle = `rgba(0, 0, 0, ${alpha})`;
  c.fill(path);
  c.restore();
}

// A thing's shadow on the ground: an ellipse round its foot (x, y) of rx by ry, cast away from the sun by its
// height and stretched along the way it falls. c: where to draw; moving: a thing that moves on its own (see movingShadows)
export function castShadow(c, x, y, rx, ry, height = 10, moving = false) {
  if (!shadowsEnabled) return;
  const sun = getSun();
  if (sun.alpha * c.globalAlpha < MIN_SHADOW_ALPHA) return;
  const ox = sun.dx * height, oy = sun.dy * height;
  const path = new Path2D();
  const cx = x + ox * 0.5, cy = y + oy * 0.5, ex = rx + Math.abs(ox) * 0.5, ey = ry + Math.abs(oy) * 0.25;
  path.ellipse(cx, cy, ex, ey, 0, 0, Math.PI * 2);
  drawShadowPath(c, path, sun.alpha, moving);
}
