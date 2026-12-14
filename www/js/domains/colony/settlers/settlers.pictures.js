// Units as pictures: a unit's figure, what it wears and what it holds drawn into a small picture of its own
// at the chosen animation rate (up to POSES_PER_SECOND), and that picture laid down where the unit
// is every frame, so it moves smoothly and only its pose is held a few frames. Measured on a Mi Pad 4 the graphics
// card was most of a frame (86% busy) carrying out the dozens of shapes each unit is drawn with, every frame; a
// picture is one call. Painted again at once when what it looks like changes (the key: what it holds, wears,
// carries, which way it faces...) or the zoom does; units take their turns on different steps, not all at once.
// (#425) Buildings the same way, but painted again only when their key or the zoom changes (they don't move), and the
// shadows their drawing casts caught as it paints and cast again from where they fell, each frame.
// The drawing code isn't changed: drawingOn points it at the picture while it paints (engine/platform/canvas.js).

import { ctx, drawingOn, getAnimationFps, getViewScale, viewOrigin } from '../../../engine/platform/index.js';
import { game } from '../../../engine/world/index.js';
import { castCaught, catchShadows, caughtShadows } from '../../world/index.js';

export const POSES_PER_SECOND = 60;
// off: every unit and building drawn straight on the screen each frame, as before (the tests compare the two)
export const unitPictures = { on: true };

/** @typedef {{ canvas: HTMLCanvasElement, key: string, scale: number, pose: number, facing: number, walk: number, w: number, h: number, left: number, up: number, shadows: any[] }} Picture */
/** @type {WeakMap<object, Picture>} */
let pictures = new WeakMap();
// Every picture painted again on its next drawing: what a key doesn't say changed for all at once (a side's colour)
export function forgetUnitPictures() { pictures = new WeakMap(); }
/** @type {WeakMap<object, number>} (a unit with no id of its own, an enemy: a number for when its turn comes) */
const turns = new WeakMap();
let nextTurn = 0;

// (#425) At most POSE_BUDGET pictures painted a frame for a new pose (what one looks like changing is painted at once
// regardless): in a big battle the rest hold their pose a little longer, but never more than
// half a second's worth of poses, instead of the frame going slow (a Mi Pad 4 with 70 units fighting: ~25 painted a frame, 20 ms)
const POSE_BUDGET = 4;
// Time cap (ms) per frame for routine pose/resize repaints so slow CPUs hold poses a frame longer instead of dropping FPS
const POSE_MS = 2;
// Zooming, the pictures aren't all painted again at the new size each frame (a Mi Pad 4 with 30 buildings and a few units:
// 35-50 fps while pinching, 60 still): the old picture is stretched to its place meanwhile, and once the zoom has stopped
// they're painted again within the frame's budget. A picture stretched past FAR_SCALE either way (too soft or too coarse)
// is painted at once
const FAR_SCALE = 1.6;
let poseBudget = { frame: -1, left: POSE_BUDGET, ms: 0 }, frameScale = 0, zooming = false;
// a frame begins (render.js)
export function newPictureFrame() {
  const scale = getViewScale();
  zooming = scale !== frameScale; frameScale = scale;
  poseBudget = { frame: poseBudget.frame + 1, left: POSE_BUDGET, ms: 0 };
}

// How many pictures have been painted and laid down since the page opened (the tests, and the performance monitor)
export const unitPictureTotals = { painted: 0, laid: 0 };

// What's round a unit of radius r, in world units: its weapon held out, a spear or a banner over its head, a shield.
// Keep equal room above and below: a down-facing held item is not behind or below a thinner vertical bound, and a
// swung blade can reach in either direction independently of facing.
// Sleeping or unarmed/unencumbered units use a tighter box so mobile GPUs don't alpha-blend huge empty margins.
/** @param {any} unit */
function boxOfUnit(unit) {
  const r = unit.visualRadius || unit.radius || 11;
  const compact = !!unit.asleep || (
    (!unit.weapon || unit.weapon === 'fist') &&
    (!unit.tool || unit.tool === 'none') &&
    !unit.banner && !unit.carrying && !unit.onRaft && !unit.torchInHand && !unit.swingT
  );
  const side = compact ? Math.max(26, r * 2.4) : Math.max(45, r * 4.1);
  return { left: side, right: side, up: side, down: side };
}
// (round a building: the biggest, the hall-sized dens, are two tiles; its shadow isn't in the picture)
const BUILDING_BOX = { left: 34, right: 34, up: 40, down: 30 };

/** @param {any} owner @param {string} key @param {number} pose @param {{ left: number, right: number, up: number, down: number }} box @param {() => void} paint @param {boolean} catching */
function drawPicture(owner, key, pose, box, paint, catching) {
  const scale = getViewScale();
  let pic = pictures.get(owner);
  // (a new pose and a new zoom wait for the frame's budget, the zoom also for its end; a changed look, a zoom far from
  // the picture's or a first picture never wait)
  const posed = !!pic && pic.key === key && pic.pose !== pose;
  const resized = !!pic && pic.key === key && pic.scale !== scale;
  const far = !!pic && resized && (pic.scale / scale > FAR_SCALE || scale / pic.scale > FAR_SCALE);
  const waiting = (posed || (resized && !zooming)) && !far;
  const poseStale = Math.round(getAnimationFps() / 2);
  const hasBudget = poseBudget.left > 0 && poseBudget.ms < POSE_MS;
  const due = !pic || pic.key !== key || far || (waiting && (hasBudget || (posed && pose - pic.pose >= poseStale)));
  if (waiting && due) poseBudget.left--;
  if (due) {
    const paintStart = performance.now();
    const { left, right, up, down } = box;
    const w = Math.max(1, Math.ceil((left + right) * scale)), h = Math.max(1, Math.ceil((up + down) * scale));
    if (!pic) { pic = { canvas: document.createElement('canvas'), key, scale, pose, facing: facingStep(owner.facing), walk: owner.walk || 0, w, h, left, up, shadows: [] }; pictures.set(owner, pic); }
    const c = pic.canvas;
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const g = c.getContext('2d');
    if (!g) { paint(); return; }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, w, h);
    g.globalAlpha = 1;
    // the owner's place at the picture's (left, up), at the screen's scale
    const base = new DOMMatrix([scale, 0, 0, scale, left * scale - owner.x * scale, up * scale - owner.y * scale]);
    g.setTransform(base);
    if (catching) catchShadows(base.inverse());
    const was = drawingOn(g);
    try { paint(); } finally {
      drawingOn(was);
      if (catching) pic.shadows = caughtShadows();
    }
    poseBudget.ms += performance.now() - paintStart;
    Object.assign(pic, { key, scale, pose, facing: facingStep(owner.facing), walk: owner.walk || 0, w, h, left, up });
    unitPictureTotals.painted++;
  }
  if (!pic) return; // (made above when there was none)
  if (catching) castCaught(pic.shadows);
  // laid on whole screen pixels (a picture laid between two is blurred), the world's (0, 0) on one too (viewOrigin): it moves
  // with the ground as the camera does. One of another zoom's is stretched to its size, soft anyway: laid where it is, not
  // rounded (rounded, it shook against the ground through a zoom, Lima 30.11)
  let x = owner.x - pic.left, y = owner.y - pic.up;
  if (pic.scale === scale) { const o = viewOrigin(scale); x = (Math.round(o.x + x * scale) - o.x) / scale; y = (Math.round(o.y + y * scale) - o.y) / scale; }
  ctx.drawImage(pic.canvas, x, y, pic.w / pic.scale, pic.h / pic.scale);
  unitPictureTotals.laid++;
}

// Draws the unit's picture where it is, painting it again first (paint(), the unit's own drawing at its place)
// when its turn has come, its key changed or the zoom did. A sleeping or motionless unit holds its picture
// until it wakes, moves, turns, or acts (at 60 anim fps, repainting 10 still/sleeping units saturated POSE_BUDGET every frame)
/** @param {any} unit @param {string} key @param {() => void} paint */
export function drawUnitPicture(unit, key, paint) {
  if (!unitPictures.on) { paint(); return; }
  const kept = pictures.get(unit);
  const acting = !!(
    unit.swingT || unit.working || unit.eating || unit.swaying || unit.onRaft ||
    unit.torchInHand || unit.torch || (unit.crafting && unit.crafting.until >= game.pathTick)
  );
  const walkUnchanged = kept ? Math.abs((unit.walk || 0) - kept.walk) < 0.05 : false;
  const still = !!unit.asleep || (!acting && walkUnchanged);
  const facing = facingStep(unit.facing);
  const box = boxOfUnit(unit);
  if (still && kept && kept.key === key && kept.facing === facing) {
    drawPicture(unit, key, kept.pose, box, paint, false);
    return;
  }
  let turn = unit.id;
  if (turn === undefined) { turn = turns.get(unit); if (turn === undefined) turns.set(unit, (turn = nextTurn++)); }
  // Cap pose repaints: 30 Hz when swinging/working/acting, 15 Hz for routine walking (movement itself still
  // interpolates at full frame rate), so weak devices don't saturate POSE_BUDGET on camp idle/patrol crowds
  const poseRate = Math.min(getAnimationFps(), acting ? 30 : 15);
  const pose = Math.floor((game.pathTick + turn) * poseRate / 60);
  drawPicture(unit, key, still && kept ? kept.pose + 1 : pose, box, paint, false);
}

// (#425) A building's picture where it stands, painted again only when its key or the zoom changes; the shadows it
// casts cast each frame from the picture's catch
/** @param {any} thing @param {string} key @param {() => void} paint */
export function drawThingPicture(thing, key, paint) {
  if (!unitPictures.on) { paint(); return; }
  drawPicture(thing, key, 0, BUILDING_BOX, paint, true);
}

// Which way a unit faces, in sixteenths of a turn (for a key: turning shows at once, not at its next pose)
/** @param {number} [facing] */
export const facingStep = facing => Math.round(((facing || 0) / (Math.PI * 2)) * 16) & 15;
