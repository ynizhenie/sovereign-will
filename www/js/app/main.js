// The start: texts and panel made, the canvas fitted, and the loop: the game in fixed steps of 1/60 s,
// drawn as often as the frame rate setting allows

import { getOpenSheet, refreshAffordability, renderConfigHud, syncHudMode, updateUI } from '../ui/index.js';
import { applyPageTexts, camera, canvas, clampCamera, fitCanvasToScreen, getViewScale, glReady, loadSetting, onTap, saveSetting } from '../engine/platform/index.js';
import { chunkPaintTotals } from '../domains/world/index.js';
import { getCameraFollowed, isPossessionCameraFollowing } from '../domains/colony/settlers/index.js';
import { game } from '../engine/world/index.js';
import { update } from './update.js';
import { render } from './render.js';
import { perfBegin, perfFrame, perfMark } from './perfmon.js';
import { isDefeated, tickAutosave, updateDefeat } from '../modes/endless/index.js';
import { syncMenuWorld } from '../modes/menu/index.js';
import { updateMusic } from './sounds.js';

// The game runs in fixed steps of 1/60 s whatever the frame rate, so it plays at the same speed on a
// 30 Hz phone and a 144 Hz monitor (much of the movement is per step). Frames are drawn as often as the
// frame-rate setting allows: 30, 60, or every screen refresh (a browser can't show more than that).
export const STEP = 1 / 60;

export const MAX_STEPS_PER_FRAME = 6; // after a long hitch, catch up at most this much instead of freezing
export const STEP_BUDGET_MS = 9; // (#322) and the steps of a frame take at most about this long (the first is always made)

// the loop's clock: when the last frame was, game time not stepped yet, when the last frame was drawn,
// and the frame-rate setting (30, 60, or 'display': every screen refresh)
export const loop = { lastTime: performance.now(), stepTime: 0, lastDrawn: 0, frameRate: loadSetting('fps', 'display') };

// One step of the game, unless it's lost: then the world stops and no more waves come
export function stepGame(dt, hud = true) {
  updateDefeat(dt);
  tickAutosave();
  if (isDefeated()) return false;
  return update(dt, hud) === true;
}

// (#322) The panels (the stock's numbers, the wave's timer, the cards) are brought up to date HUD_PER_SECOND times a second, not
// at every step of the game: the page was gone through sixty times a second (and several times a frame on a slow device, a step
// each), a fifth of what a quiet step cost. Prices short of stock every third time, about as often as before
// (#425: 10 on an Android device: the panels' text laid out again twenty times a second was 2 ms of a phone's frame)
const HUD_PER_SECOND = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent || '') ? 10 : 20;
const hud = { due: false, last: 0, count: 0 };
function refreshHud(now) {
  if (!hud.due || now - hud.last < 1000 / HUD_PER_SECOND - 1) return;
  hud.due = false; hud.last = now;
  updateUI();
  if (++hud.count % 3 === 0 && (getOpenSheet() === 'colony' || document.getElementById('selected-bar')?.classList.contains('has-settler'))) {
    refreshAffordability(true);
  }
}

export function gameLoop(now) {
  // (the next frame asked for first: a frame that fails doesn't stop the game for good)
  requestAnimationFrame(gameLoop);
  perfBegin(now);
  if (typeof syncMenuWorld === 'function') syncMenuWorld(); // the world behind the main menu
  syncHudMode();
  if (typeof updateMusic === 'function') updateMusic();
  perfMark('loop');
  loop.stepTime += Math.min(0.25, (now - loop.lastTime) / 1000);
  loop.lastTime = now;
  let steps = 0;
  const started = performance.now();
  if (detail.lastFrame) detail.worst = Math.max(detail.worst, now - detail.lastFrame);
  detail.lastFrame = now;
  // (#322) On a slow device the steps owed are not all made in one frame whatever they cost (that left a frame of many long
  // steps and one drawing, five or six a second): past STEP_BUDGET_MS the frame is drawn, and the game goes a little slow
  // (the rest of what's owed is let go) instead of the screen going slow
  while (loop.stepTime >= STEP && steps < MAX_STEPS_PER_FRAME && (steps === 0 || performance.now() - started < STEP_BUDGET_MS)) {
    rememberPositions();
    if (stepGame(STEP, false)) hud.due = true;
    loop.stepTime -= STEP;
    steps++;
  }
  if (loop.stepTime >= STEP && (steps === MAX_STEPS_PER_FRAME || performance.now() - started >= STEP_BUDGET_MS)) loop.stepTime = 0;
  const stepped = performance.now();
  detail.step += stepped - started;

  let drawn = 0;
  if (frameDue(now)) {
    fitCanvasToScreen(); // cheap unless the game area changed size (rotation, panels)
    drawBetweenSteps(Math.min(1, loop.stepTime / STEP), render);
    drawn = performance.now() - stepped;
    detail.draw += drawn;
    countFrame(now);
  }
  // Run DOM HUD updates after canvas rendering so ctx.font calls inside render() don't force a synchronous style recalc
  refreshHud(now);
  perfMark('hud');
  perfFrame(now, performance.now(), stepped - started, drawn, steps); // (the performance monitor, when it's on: see perfmon.js)
}

// (#322) Smooth on a fast screen: the game moves in steps of 1/60 s, but a 120 or 144 Hz screen shows a frame
// two or more times a step. Each frame draws what moves (settlers, enemies, boars, arrows, the camera on the
// one possessed) where it is between its last step and this one, by how far into the next step the frame
// falls; then puts it back. A jump (a ghost back by its grave, a settler through a portal) isn't smoothed
const movingLists = () => [game.settlers, game.enemies, game.boars, game.scouts, game.projectiles];
export function rememberPositions() {
  for (const list of movingLists()) for (const o of list) { o.prevX = o.x; o.prevY = o.y; }
  camera.prevX = camera.x; camera.prevY = camera.y;
}

export function drawBetweenSteps(alpha, draw) {
  /** @type {[any, number, number][]} */
  const moved = [];
  if (alpha < 1) {
    for (const list of movingLists()) {
      for (const o of list) {
        if (o.prevX === undefined) continue;
        const dx = o.x - o.prevX, dy = o.y - o.prevY;
        if ((dx || dy) && Math.abs(dx) < 40 && Math.abs(dy) < 40) { moved.push([o, o.x, o.y]); o.x = o.prevX + dx * alpha; o.y = o.prevY + dy * alpha; }
      }
    }
  }
  // Interpolate the camera following a possessed settler between simulation steps.
  // (Plague already smooths camera in tickPlague: interpolating it here a second time made the
  // hero, his units and shadows alternate between two camera positions while he moved.)
  const followed = game.settlers.find(s => s.isPossessed) || getCameraFollowed();
  const smoothPossessionCamera = followed && isPossessionCameraFollowing() && camera.prevX !== undefined;
  const cam = followed ? { x: camera.x, y: camera.y } : null;
  if (smoothPossessionCamera) {
    camera.x = camera.prevX + (camera.x - camera.prevX) * alpha;
    camera.y = camera.prevY + (camera.y - camera.prevY) * alpha;
    clampCamera();
  } else if (followed) { camera.x = followed.x; camera.y = followed.y; clampCamera(); }
  try { draw(); } finally {
    for (const [o, x, y] of moved) { o.x = x; o.y = y; }
    if (cam) { camera.x = cam.x; camera.y = cam.y; }
  }
}

// Is a frame to be drawn at `now`, under the frame-rate setting? Each one is due a whole interval after the
// last one was due, not after it was drawn: drawn after, a 60 cap gave every third refresh on a 144 Hz
// screen (48 fps) and every other one at 90 Hz (45) (#197). After a hitch it doesn't rush to catch up.
export function frameDue(now) {
  const limit = Number(loop.frameRate);
  if (!limit) return true;
  const interval = 1000 / limit;
  if (now - loop.lastDrawn < interval - 1) return false;
  loop.lastDrawn = Math.max(loop.lastDrawn + interval, now - interval);
  return true;
}

// ---- FPS counter (Settings): frames drawn over the last second
export const fpsCounter = document.getElementById('fps-counter');

export let framesThisSecond = 0, secondStart = 0;

// A tap on the counter opens its detail, for telling what a slow device is slow at: over the last second, what a frame
// took in the game's steps and in drawing (the page's own work: if these are small and the frames few, it's the graphics
// card or the browser that can't keep up), the longest wait between two frames, the ground's pieces painted and how long
// that took, whether the WebGL trial is really on, and the canvas's size and the zoom
const detail = { on: loadSetting('fpsDetail', 'off') === 'on', step: 0, draw: 0, worst: 0, lastFrame: 0, paints: { count: 0, ms: 0 } };

export function countFrame(now) {
  framesThisSecond++;
  if (now - secondStart >= 1000) {
    if (!fpsCounter.hidden) {
      let text = `${Math.round(framesThisSecond * 1000 / (now - secondStart))} FPS`;
      if (detail.on) {
        const paints = chunkPaintTotals(), n = Math.max(1, framesThisSecond);
        text += `\nstep ${(detail.step / n).toFixed(1)} draw ${(detail.draw / n).toFixed(1)} worst ${Math.round(detail.worst)} ms`
          + `\npaints ${paints.count - detail.paints.count} (${Math.round(paints.ms - detail.paints.ms)} ms)`
          + `\nGL ${glReady() ? 'on' : 'off'} ${canvas.width}x${canvas.height} z${getViewScale().toFixed(2)}`;
        detail.paints = paints;
      }
      fpsCounter.textContent = text;
    }
    detail.step = 0; detail.draw = 0; detail.worst = 0;
    framesThisSecond = 0;
    secondStart = now;
  }
}
if (fpsCounter) onTap(fpsCounter, () => { detail.on = !detail.on; saveSetting('fpsDetail', detail.on ? 'on' : 'off'); detail.paints = chunkPaintTotals(); });

// What this file sets up as the game starts (called by app/boot.js)
export function initMain() {
  applyPageTexts();
  renderConfigHud();
  if (loop.frameRate === 'unlimited') loop.frameRate = 'display'; // the old "no limit" setting
  fitCanvasToScreen();
  requestAnimationFrame(gameLoop);
}
