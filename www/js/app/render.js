// One frame: the ground, then everything on it, layer by layer, then the marks over it

import { TILE_SIZE, forEachInRect, game, getTileIndex, townHall } from '../engine/world/index.js';
import { camera, canvas, ctx, getViewRect, getViewScale, glBeginFrame, glCamera, glEndFrame, glReady, viewOrigin } from '../engine/platform/index.js';
import { drawEnemies, drawEnemyRafts, drawEnemyShadows, drawEnemyTentSites, drawEnemyTents, drawLoot, getEnemyDef } from '../domains/conflict/waves/index.js';
import { drawAllSpeech, drawDung, drawLevelIndicator, drawSelectedPaths, drawSettlerShadows, drawSettlers, getUnitDisplayProgressionTrack, getUnitLevel, hasUnitProgression, simpleUnit, newPictureFrame, staffTipAt } from '../domains/colony/settlers/index.js';
import { drawPiles, drawStoreContents } from '../domains/colony/storage/index.js';
import { drawBoars, drawWallows } from '../domains/economy/hunting/index.js';
import { drawBaseZoneBoundary, drawFarmPlots, drawFarmZones } from '../domains/economy/farming/index.js';
import { depthSortedTrees, drawBackroomsNatureFront, drawCactiBouldersGrassBushes, drawDepthTree, drawWindLeaves, keepNatureOnCard, treesToDrawOver, drawPriorityMarks, drawStillShadows, drawSticksPebblesOre, drawTrees, stillShadowsVersion } from '../domains/economy/gathering/index.js';
import { drawBlueprints, drawBuildGrid, drawBuildings, drawLitWindows, drawMenuOutpostHealthBar, drawTownHall, drawUpgrades } from '../domains/economy/building/index.js';
import { drawBloodOnGround, drawCorpses, drawProjectiles } from '../domains/conflict/combat/index.js';
import { drawBlight, drawPlagueReviveEffects, drawRaising, drawSouls } from '../domains/factions/undead/index.js';
import { beginShadowFrame, drawDarkness, drawFireflies, drawFog, drawGrassGround, drawMapBorder, drawPaths, drawShadowLayer, endShadowFrame, drawRocks, drawSand, drawTerritory, drawWater, drawWeatherScreen, drawWeatherWorld, isContinentMap, isVisible, setPrewarmingChunks, setStaffTip } from '../domains/world/index.js';
import { isDefeated } from '../modes/endless/index.js';
import { battle, drawBackroomsFloor, drawBackroomsGroundTiles, drawBattleOverlay, drawBattleResult } from '../modes/battle/index.js';
import { drawMoraleMarks } from '../domains/conflict/morale/index.js';
import { perfMark } from './perfmon.js';
import { drawTrader } from '../domains/colony/trader/index.js';

/** @type {{ depth: number, order: number, actor: any, draw: (actor: any) => void }[]} */
const sceneItems = [];
/** @type {Set<number>} */
const nearSet = new Set();
// (a necromancer's staff's light from its stone as drawn: the world's lights don't reach into the colony's drawing)
setStaffTip(staffTipAt);

let ctxDirty = false;

export function render() {
  newPictureFrame(); // (#425: the units' pictures painted this frame, counted from here)
  if (game.loading) {
    if (!game.loadingRender) return; // (#326) keep the last frame under the loading screen while the world is made
    game.loadingRenderFrame = (game.loadingRenderFrame || 0) + 1;
  }
  // Recover cleanly if a previous frame threw mid-render and left a leaked transform/clip on ctx
  if (ctxDirty) {
    ctxDirty = false;
    if (typeof /** @type {any} */ (ctx).reset === 'function') /** @type {any} */ (ctx).reset();
    else { for (let i = 0; i < 32; i++) ctx.restore(); ctx.setTransform(1, 0, 0, 1, 0, 0); }
  } else {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  // (#326) past the map's edge: the fog's own dark
  // (the ground on the graphics card's canvas under this one: this one clear to begin with, see engine/platform/gl.js)
  const onCard = glReady();
  if (onCard) { glBeginFrame(canvas.width, canvas.height); ctx.clearRect(0, 0, canvas.width, canvas.height); }
  else { ctx.fillStyle = '#0b0f14'; ctx.fillRect(0, 0, canvas.width, canvas.height); }
  let left = 0, top = 0, right = canvas.width, bottom = canvas.height;
  ctx.save();
  try {
    const viewScale = getViewScale();
    const origin = viewOrigin(viewScale);
    ctx.translate(origin.x, origin.y);
    ctx.scale(viewScale, viewScale);
    if (onCard) { glCamera(viewScale, origin.x, origin.y); keepNatureOnCard(); }
    // the map on the screen, on whole pixels: a fractional edge leaves a resampling fringe outside it
    const transform = ctx.getTransform();
    left = Math.ceil(transform.e); top = Math.ceil(transform.f);
    right = Math.floor(transform.a * game.WORLD_WIDTH + transform.e);
    bottom = Math.floor(transform.d * game.WORLD_HEIGHT + transform.f);
    if (isContinentMap()) {
      ctx.beginPath();
      ctx.rect((left - transform.e) / transform.a, (top - transform.f) / transform.d,
        (right - left) / transform.a, (bottom - top) / transform.d);
      ctx.clip();
      ctx.beginPath();
    }
    beginShadowFrame(ctx); // (the shadows drawn in the world from here are kept for the next frame's, see drawShadowLayer)
    perfMark('d:start');

  if (game.gameMode === 'battle' && battle.field === 'backrooms') {
    drawBackroomsFloor();
  }
  else drawGrassGround();
  perfMark('d:ground');
  drawPaths(); // (#248)

  const terrain = getTileIndex();
  drawSand(); // (the desert's tiles, over the ground they cover)
  const backroomsBattle = game.gameMode === 'battle' && battle.field === 'backrooms';
  if (backroomsBattle) drawBackroomsGroundTiles(battle.environment);
  drawMapBorder(); // (over the sand: the field's edge is the same on a desert as on a glade)
  if (game.gameMode === 'battle') drawBattleOverlay(); // deployment zones stay visible during the fight and result
  drawBlight();
  drawFarmZones();
  drawBuildGrid();
  drawWater(terrain);
  drawRocks(terrain, backroomsBattle);
  if (backroomsBattle) drawBackroomsNatureFront();
  drawTerritory(); // (the base's land, #299)
  drawBaseZoneBoundary();
  drawEditorOutposts();
  perfMark('d:terrain');
  // all the shadows at once, on the ground under everything that stands on it (world.daytime.js)
  drawShadowLayer(drawStillShadows, () => { drawSettlerShadows(); drawEnemyShadows(); }, undefined, stillShadowsVersion);
  perfMark('d:shadows');
  drawWallows(); // (the ground boars dug, on the ground, #326)
  drawSelectedPaths(); // (where the picked ones are going, #326)
  drawSticksPebblesOre();
  drawLoot();
  drawPiles(); // (#248)
  drawTownHall();
  drawTrees();
  drawCactiBouldersGrassBushes();
  perfMark('d:nature');
  drawFarmPlots();
  drawPriorityMarks();
  drawBlueprints();
  drawBuildings();
  drawUpgrades(); // (over what they replace, #261)
  drawStoreContents(); // (#248)
  drawEnemyTents();
  drawEnemyRafts();
  drawBloodOnGround();
  drawDung();
  drawCorpses();
  drawLoot(true);
  drawEnemyTentSites();
  perfMark('d:buildings');
  drawDepthSortedScene();
  drawWindLeaves();
  perfMark('d:units');
  drawMenuOutpostHealthBar();
  drawUnitLevelIndicators();
  drawMoraleMarks();
  drawAllSpeech(ctx); // what they say, over them all and their panic marks (#252, #279)
  drawRaising();
  drawPlagueReviveEffects();
  drawSouls(); // (flying into a necromancer's lantern, out of it into a grave, #326)
  drawProjectiles();
  perfMark('d:marks');
  drawWeatherWorld(); // (the water moving, the desert's shimmer, fog, #308)
  drawFog(); // (what the colony hasn't seen dark, what it doesn't see now dimmed, #299)
  endShadowFrame();
  perfMark('d:weather/fog');
  } catch (err) {
    ctxDirty = true;
    throw err;
  } finally {
    ctx.restore();
    const m = ctx.getTransform();
    if (m.a !== 1 || m.b !== 0 || m.c !== 0 || m.d !== 1 || m.e !== 0 || m.f !== 0) ctxDirty = true;
  }
  // (the graphics card's canvas isn't clipped to the map: its ground's pieces land on the nearest pixel and its wavelets reach past
  // the edge tiles, so a pixel of sea showed round the map past the fog when the camera went past the edge (Lima). Outside the
  // map: the fog's own dark over it, as without the card)
  if (onCard) {
    ctx.fillStyle = '#0b0f14';
    const w = canvas.width, h = canvas.height, x0 = Math.max(0, left), y0 = Math.max(0, top), x1 = Math.min(w, right), y1 = Math.min(h, bottom);
    if (y0 > 0) ctx.fillRect(0, 0, w, y0);
    if (y1 < h) ctx.fillRect(0, y1, w, h - y1);
    if (x0 > 0) ctx.fillRect(0, y0, x0, y1 - y0);
    if (x1 < w) ctx.fillRect(x1, y0, w - x1, y1 - y0);
  }
  if (onCard) glEndFrame();
  perfMark('d:gl');
  try {
    drawDarkness(); // (night, with its lights, #257)
    drawFireflies();
    drawLitWindows(); // (the hall's, bright in the dark)
    drawWeatherScreen(); // (rain, lightning, #308)
  } catch (err) {
    ctxDirty = true;
    throw err;
  }
  perfMark('d:night/rain');

  if (game.gameMode === 'battle') drawBattleResult();
  // lost: the world dims a little under the defeat screen (an HTML overlay, see updateDefeat)
  if (isDefeated()) { ctx.fillStyle = 'rgba(0, 0, 0, 0.25)'; ctx.fillRect(0, 0, canvas.width, canvas.height); }
}

// (#425) a unit's level worked out every LEVEL_STEPS game steps, not every frame for every unit (its track, its
// experience against the thresholds: a big battle's frame spent more on that than on the numbers' pictures)
const LEVEL_STEPS = 30;
/** @type {WeakMap<object, { tick: number, level: number }>} */
const levels = new WeakMap();
const levelOf = unit => {
  const kept = levels.get(unit);
  if (kept && game.pathTick >= kept.tick && game.pathTick - kept.tick < LEVEL_STEPS) return kept.level;
  const level = hasUnitProgression(unit) ? getUnitLevel(unit, getUnitDisplayProgressionTrack(unit)) : 0;
  levels.set(unit, { tick: game.pathTick, level });
  return level;
};

function drawUnitLevelIndicators() {
  if (simpleUnit()) return;
  const view = getViewRect(60);
  for (const unit of game.settlers) {
    if (unit.ancientStoneGolem && !unit.golemActive) continue;
    if (unit.x < view.x0 || unit.x > view.x1 || unit.y < view.y0 || unit.y > view.y1) continue;
    const level = levelOf(unit);
    if (!level) continue;
    const radius = unit.visualRadius || unit.radius || 11, top = unit.y - radius * 1.45;
    drawLevelIndicator(unit.x - 18, top - 4, level);
  }
  for (const list of [game.enemies, game.scouts]) for (const unit of list) {
    if (unit.ancientStoneGolem && !unit.golemActive) continue;
    if (!isVisible(unit.x, unit.y) || unit.x < view.x0 || unit.x > view.x1 || unit.y < view.y0 || unit.y > view.y1) continue;
    const level = levelOf(unit);
    if (!level) continue;
    const radius = unit.visualRadius || unit.radius || 11, top = unit.y - radius * 1.45;
    drawLevelIndicator(unit.x - 18, top - 4, level);
  }
}

export function prewarmMenuScene() {
  setPrewarmingChunks(true);
  try {
    render();
  } finally {
    setPrewarmingChunks(false);
  }
}

export function drawDepthSorted(items) {
  items.sort((a, b) => a.depth - b.depth || a.order - b.order);
  for (const item of items) item.draw();
}

function drawDepthSortedScene() {
  // With the trial on, the trees' pictures are kept on the graphics card's canvas (under this one). Here only the trees
  // that something stands by or behind (a unit, a building) are drawn, in their turn by depth, over their kept picture: so
  // that they cover what's behind them and are covered by what's in front. `near`: the tiles such trees stand on
  const onCard = glReady() && !(game.gameMode === 'battle' && battle.field === 'backrooms');
  const trees = onCard ? null : depthSortedTrees();
  if (trees && !trees.length) {
    drawBoars();
    drawSettlers();
    drawEnemies();
    return;
  }
  const view = getViewRect(60);
  let count = 0;
  const add = (actor, depth, order, draw) => {
    let item = sceneItems[count];
    if (!item) sceneItems[count] = item = { depth, order, actor, draw };
    else { item.depth = depth; item.order = order; item.actor = actor; item.draw = draw; }
    count++;
  };
  /** @type {Set<number> | null} */
  const near = onCard ? (nearSet.clear(), nearSet) : null;
  const T = TILE_SIZE, SPAN = 4096;
  const markNear = o => {
    const gx = Math.floor(o.x / T), gy = Math.floor(o.y / T);
    for (let dy = -1; dy <= 2; dy++) for (let dx = -1; dx <= 1; dx++) if (gx + dx >= 0 && gy + dy >= 0) /** @type {Set<number>} */ (near).add((gy + dy) * SPAN + gx + dx);
  };
  const addActors = (list, offset, order, draw) => {
    for (const actor of list) {
      if (actor.x < view.x0 || actor.x > view.x1 || actor.y < view.y0 || actor.y > view.y1) continue;
      // Ghosts pass through the depth-sorted trees; drawing them above those trees avoids a sudden layer switch.
      add(actor, actor.ghostly ? Number.MAX_VALUE : actor.y + offset(actor), order, draw);
      if (near) markNear(actor);
    }
  };
  addActors(game.boars, () => 9, 1, boar => drawBoars(boar));
  addActors(game.settlers, settler => (settler.visualRadius || settler.radius || 11) * 0.95, 2, settler => drawSettlers(settler));
  if (game.trader) addActors([game.trader], trader => trader.visualRadius * 0.95, 2.5, drawTrader);
  addActors(game.enemies, enemy => (enemy.visualRadius || enemy.radius || 11) * 0.95, 3, enemy => drawEnemies(enemy));
  addActors(game.scouts, enemy => (enemy.visualRadius || enemy.radius || 11) * 0.95, 3, enemy => drawEnemies(enemy));
  if (near) {
    forEachInRect(game.buildings, view.x0, view.y0, view.x1, view.y1, markNear);
    for (const list of [game.blueprints, game.enemyTents, game.corpses, game.loot, game.piles]) for (const o of list) if (o.x >= view.x0 && o.x <= view.x1 && o.y >= view.y0 && o.y <= view.y1) markNear(o);
    markNear(townHall); markNear({ x: townHall.x - T, y: townHall.y - T }); markNear({ x: townHall.x + T, y: townHall.y + T });
  }
  for (const tree of near ? treesToDrawOver(near, SPAN, view) : /** @type {any[]} */ (trees)) add(tree, tree.y + 13, 0, drawDepthTree);
  sceneItems.length = count;
  sceneItems.sort((a, b) => a.depth - b.depth || a.order - b.order);
  for (const item of sceneItems) item.draw(item.actor);
}

function drawEditorOutposts() {
  if (game.gameMode !== 'editor') return;
  game.editorOutposts.forEach((outpost, i) => {
    ctx.save();
    ctx.fillStyle = '#641e16';
    ctx.strokeStyle = '#f5b041';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(outpost.x, outpost.y, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f5b041';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(i + 1), outpost.x, outpost.y);
    ctx.restore();
  });
  game.editorRuins.forEach((ruin, i) => {
    ctx.save();
    ctx.fillStyle = '#34495e';
    ctx.strokeStyle = '#d4ac0d';
    ctx.lineWidth = 2;
    ctx.fillRect(ruin.x - 10, ruin.y - 8, 20, 16);
    ctx.strokeRect(ruin.x - 10, ruin.y - 8, 20, 16);
    ctx.beginPath(); ctx.moveTo(ruin.x - 10, ruin.y - 2); ctx.lineTo(ruin.x + 10, ruin.y - 2); ctx.stroke();
    ctx.fillStyle = '#f9e79f';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(i + 1), ruin.x, ruin.y + 3);
    ctx.restore();
  });
}
