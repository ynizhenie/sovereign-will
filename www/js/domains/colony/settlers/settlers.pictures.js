// Units as pictures: a unit's figure, what it wears and what it holds drawn into a small picture of its own
// POSES_PER_SECOND times a second (Lima's pick of the comparison was 12; seen in play the figures stepped at what
// looked like 5 fps against their smooth gliding, so 30: a weak device's limit is the budget a frame, see POSE_BUDGET), and that picture laid down where the unit
// is every frame, so it moves smoothly and only its pose is held a few frames. Measured on a Mi Pad 4 the graphics
// card was most of a frame (86% busy) carrying out the dozens of shapes each unit is drawn with, every frame; a
// picture is one call. Painted again at once when what it looks like changes (the key: what it holds, wears,
// carries, which way it faces...) or the zoom does; units take their turns on different steps, not all at once.
// (#425) Buildings the same way, but painted again only when their key or the zoom changes (they don't move), and the
// shadows their drawing casts caught as it paints and cast again from where they fell, each frame.
// The drawing code isn't changed: drawingOn points it at the picture while it paints (engine/platform/canvas.js).

import { ctx, drawingOn, getViewScale, viewOrigin } from '../../../engine/platform/index.js';
import { game } from '../../../engine/world/index.js';
import { castCaught, catchShadows, caughtShadows } from '../../world/index.js';

export const POSES_PER_SECOND = 30;
// off: every unit and building drawn straight on the screen each frame, as before (the tests compare the two)
export const unitPictures = { on: true };
const STEPS_PER_POSE = Math.round(60 / POSES_PER_SECOND); // (the game's steps are 60 a second)

/** @typedef {{ canvas: HTMLCanvasElement, key: string, scale: number, pose: number, w: number, h: number, left: number, up: number, shadows: any[] }} Picture */
/** @type {WeakMap<object, Picture>} */
let pictures = new WeakMap();
// Every picture painted again on its next drawing: what a key doesn't say changed for all at once (a side's colour)
export function forgetUnitPictures() { pictures = new WeakMap(); }
/** @type {WeakMap<object, number>} (a unit with no id of its own, an enemy: a number for when its turn comes) */
const turns = new WeakMap();
let nextTurn = 0;

// (#425) At most POSE_BUDGET pictures painted a frame for a new pose (what one looks like changing is painted at once
// regardless): in a big battle the rest hold their pose a little longer, but never more than
// POSE_STALE poses, instead of the frame going slow (a Mi Pad 4 with 70 units fighting: ~25 painted a frame, 20 ms)
// (the stale limit in time: half a second, as it was at 12 poses a second)
const POSE_BUDGET = 8, POSE_STALE = Math.round(POSES_PER_SECOND / 2);
// Zooming, the pictures aren't all painted again at the new size each frame (a Mi Pad 4 with 30 buildings and a few units:
// 35-50 fps while pinching, 60 still): the old picture is stretched to its place meanwhile, and once the zoom has stopped
// they're painted again within the frame's budget. A picture stretched past FAR_SCALE either way (too soft or too coarse)
// is painted at once
const FAR_SCALE = 1.6;
let poseBudget = { frame: -1, left: POSE_BUDGET }, frameScale = 0, zooming = false;
// a frame begins (render.js)
export function newPictureFrame() {
  const scale = getViewScale();
  zooming = scale !== frameScale; frameScale = scale;
  poseBudget = { frame: poseBudget.frame + 1, left: POSE_BUDGET };
}

// How many pictures have been painted and laid down since the page opened (the tests, and the performance monitor)
export const unitPictureTotals = { painted: 0, laid: 0 };

// What's round a unit of radius r, in world units: its weapon held out, a spear or a banner over its head, a shield.
// (#425: measured over every battle preset fighting, in radii: 3.77 to a side (a crossbow or a bow drawn, either way
// it faces), 2.27 up, 1.77 down; a box with room to spare round that: wider than the 3.3 it was (a drawn bow's tip
// was cut), and not 4.6 up, a fifth fewer pixels to paint and lay)
/** @param {number} r */
const boxOf = r => { const side = Math.max(45, r * 4.1); return { left: side, right: side, up: Math.max(30, r * 2.7), down: Math.max(23, r * 2.1) }; };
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
  const due = !pic || pic.key !== key || far || (waiting && (poseBudget.left > 0 || (posed && pose - pic.pose >= POSE_STALE)));
  if (waiting && due) poseBudget.left--;
  if (due) {
    const { left, right, up, down } = box;
    const w = Math.max(1, Math.ceil((left + right) * scale)), h = Math.max(1, Math.ceil((up + down) * scale));
    if (!pic) { pic = { canvas: document.createElement('canvas'), key, scale, pose, w, h, left, up, shadows: [] }; pictures.set(owner, pic); }
    const c = pic.canvas;
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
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
    Object.assign(pic, { key, scale, pose, w, h, left, up });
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
// when its turn has come, its key changed or the zoom did
/** @param {any} unit @param {string} key @param {() => void} paint */
export function drawUnitPicture(unit, key, paint) {
  if (!unitPictures.on) { paint(); return; }
  let turn = unit.id;
  if (turn === undefined) { turn = turns.get(unit); if (turn === undefined) turns.set(unit, (turn = nextTurn++)); }
  const pose = Math.floor((game.pathTick + turn) / STEPS_PER_POSE);
  drawPicture(unit, key, pose, boxOf(unit.visualRadius || unit.radius || 11), paint, false);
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
