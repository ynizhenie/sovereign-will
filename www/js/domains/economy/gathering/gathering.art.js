// What nature looks like (#251): seen from above, a soft shadow under what stands up, each a little
// different from the next of its kind (by where it stands: tileVariantHash), so a forest isn't one tree
// stamped over and over

import { animationTime, ctx } from '../../../engine/platform/index.js';
import { castShadow, drawShadowPath, tileVariantHash, windSway, windVector } from '../../world/index.js';
import { GAME_CONFIG } from '../../../content/configs/index.js';
import { game, thingAt } from '../../../engine/world/index.js';
import { drawStoneWall } from '../building/index.js';

// Where it's drawn: the screen, or (#322) a picture of a piece of the ground (paintOn)
/** @type {CanvasRenderingContext2D | null} */
let target = null;
const pen = () => target || ctx;
export function paintOn(g) { target = g; }
// (a picture of tufts is painted with the wind still: they're too small to be seen swaying that far out)
let still = false;
export function paintStill(on) { still = on; }

// (#322) A picture of one of a kind (gathering.sprites.js) is painted as a variant given here, without its shadow (the shadows of
// all on the screen are laid down together), and a tuft of grass leaning a given way
/** @type {number | null} */
let forced = null;
let shadows = true;
/** @type {number | null} */
let fixedSway = null;
/** @param {number | null} h @param {boolean} [withShadow] @param {number | null} [sway] */
export function paintVariant(h, withShadow = true, sway = null) { forced = h; shadows = withShadow; fixedSway = sway; }

export const TREE_VARIANTS = 48;
export const spriteVariantHash = (kind, variant) => tileVariantHash(variant * 7919 + kind.length, variant * 104729 + 13);
const variant = o => (forced !== null ? forced : tileVariantHash(Math.round(o.x), Math.round(o.y)));
const treeVariant = o => forced !== null ? forced
  : spriteVariantHash('tree', tileVariantHash(Math.round(o.x), Math.round(o.y)) % TREE_VARIANTS);
const isSavanna = o => o.savanna === true || thingAt(game.savannaTiles, o.x, o.y);
const blob = (x, y, r, fill) => { pen().fillStyle = fill; pen().beginPath(); pen().arc(x, y, r, 0, Math.PI * 2); pen().fill(); };
// (#307) cast away from the sun by the thing's height (about its size)
const groundShadow = (x, y, rx, ry) => { if (shadows) castShadow(pen(), x, y + 4, rx, ry, rx * 0.9); };
// each kind's shadow as its art casts it: [dx, dy, rx, ry] from where the thing stands (for the shadows laid down together)
export const SHADOWS = { stump: [0, -2, 4, 2], tree: [0, 0, 14, 10], cactus: [0, 6, 8, 4], boulder: [0, 2, 12, 8], grass: [0, -2, 8, 2.8], bush: [0, 2, 11, 7], stick: [0, -3, 7, 2], pebbles: [0, -3, 5, 2] };

const TREE_PALETTES = [
  ['#1e3d14', '#2e5d20', '#3e7a2c'],
  ['#254519', '#376b27', '#57903a'],
  ['#263e17', '#496a25', '#78943a'],
  ['#1b3d20', '#32643a', '#5b9150'],
  ['#3b4818', '#5e7026', '#91a245'],
  ['#203d2d', '#376949', '#61946b'],
  ['#34451b', '#577432', '#8eaa54']
];
const APPLE_TREE_PALETTES = [['#27501a', '#3f7a2a', '#5a9a3c'], ['#315a22', '#4b8731', '#70aa49']];
const SAVANNA_TREE_PALETTES = [
  ['#596936', '#7b8b43', '#a2ad55'],
  ['#5d6d38', '#829148', '#b0b45d'],
  ['#536332', '#73843f', '#99a64d']
];
const FALLEN_TREE_PALETTES = [
  ['#1e3d14', '#2e5d20', '#3e7a2c'],
  ['#1b3912', '#2a581d', '#3a7328'],
  ['#21421a', '#336527', '#448434']
];
const TREE_CROWNS = [
  [[0, -24, 7.5], [-8, -18, 7], [8, -17, 7], [-4, -10, 7], [5, -9, 6]],
  [[-12, -16, 7], [-5, -21, 7], [5, -20, 7], [13, -15, 6], [0, -11, 7]],
  [[-12, -19, 7], [-8, -11, 7], [1, -22, 8], [10, -17, 7], [12, -9, 6]],
  [[-9, -21, 7], [0, -17, 8], [9, -21, 7], [-8, -10, 6], [8, -10, 6]],
  [[-14, -15, 6], [-8, -21, 7], [1, -17, 8], [8, -23, 7], [14, -13, 6]]
];
const FALLEN_TREE_CROWNS = [
  [[-10, 0, 5], [-5, -2, 6], [2, 0, 7], [9, -1, 5]],
  [[-11, -1, 4.5], [-5, 1, 6], [1, -2, 5], [7, 1, 6], [12, -1, 4]],
  [[-10, 1, 5], [-6, -2, 5], [0, 0, 6], [7, -2, 5], [11, 1, 4]],
  [[-12, 0, 4], [-7, -2, 5], [-1, 1, 5], [5, -2, 5], [11, 0, 5]],
  [[-8, 0, 5], [-3, -2, 6], [4, 0, 6], [10, -1, 5]]
];
const SAVANNA_CROWN_SHAPES = [
  { spread: 1.04, peak: -28, left: -20, right: -17 },
  { spread: 0.96, peak: -31, left: -19, right: -23 },
  { spread: 1.12, peak: -26, left: -16, right: -20 },
  { spread: 1.00, peak: -33, left: -22, right: -18 },
  { spread: 1.08, peak: -29, left: -17, right: -24 }
];
const PALM_STYLES = [
  { lean: -1.5, height: 21, length: 19, dark: '#1e7040', light: '#45a85a', fronds: [-2.65, -2.0, -1.45, -0.85, -0.25] },
  { lean: 2.5, height: 24, length: 17, dark: '#24613a', light: '#4b9b52', fronds: [-2.8, -2.2, -1.65, -1.05, -0.4, 0.35] },
  { lean: -3, height: 23, length: 18, dark: '#1e7040', light: '#55ad61', fronds: [-2.9, -2.35, -1.8, -1.2, -0.6, 0.05] },
  { lean: 1, height: 26, length: 20, dark: '#24613a', light: '#58a85c', fronds: [-2.8, -2.1, -1.45, -0.75, -0.1] },
  { lean: -2, height: 20, length: 16, dark: '#1b6039', light: '#48a75b', fronds: [-3.0, -2.45, -1.9, -1.35, -0.8, -0.25] },
  { lean: 3, height: 25, length: 19, dark: '#266b3c', light: '#61ad5a', fronds: [-2.7, -2.0, -1.35, -0.7, -0.05, 0.6] },
  { lean: 0, height: 22, length: 21, dark: '#1e7040', light: '#56a963', fronds: [-3.05, -2.5, -1.95, -1.4, -0.85, -0.3, 0.25] }
];
const LOG_BARKS = ['#5d4037', '#5d4037', '#624331', '#684833', '#573a2e', '#674432', '#5b4130'];
const treeShape = h => h % TREE_PALETTES.length;

function treePalette(t, h) {
  if (t.apple) return APPLE_TREE_PALETTES[h & 1];
  if (isSavanna(t)) return SAVANNA_TREE_PALETTES[(h >>> 1) % SAVANNA_TREE_PALETTES.length];
  return TREE_PALETTES[treeShape(h)];
}

function drawExtraTreeCrown(x, y, h, shape, dark, mid, light) {
  const clusters = TREE_CROWNS[shape - 2];
  for (const [k, [dx, dy, radius]] of clusters.entries()) {
    const px = x + dx + ((h >>> (k * 3)) % 3) - 1, py = y + dy + ((h >>> (k * 4 + 2)) % 3) - 1;
    blob(px, py, radius, dark);
  }
  for (const [k, [dx, dy, radius]] of clusters.entries()) {
    blob(x + dx * 0.6 + ((h >>> (k * 3 + 1)) % 3) - 1, y + dy * 0.6 + 1, radius * 0.66, mid);
  }
  for (let k = 0; k < 4; k++) {
    const [dx, dy] = clusters[(k * 2 + shape) % clusters.length];
    blob(x + dx * 0.62, y + dy * 0.68, 2.8 + (k % 2) * 0.6, light);
  }
}

function drawExtraSavannaCrown(g, x, y, h, shape, width, lean, greens) {
  const form = SAVANNA_CROWN_SHAPES[shape - 2];
  g.fillStyle = greens[0];
  g.beginPath();
  g.moveTo(x - width * form.spread, y - 14);
  g.quadraticCurveTo(x - width * (form.spread + 0.08), y - 21, x - width * 0.58, y + form.left);
  g.quadraticCurveTo(x - width * 0.24, y + form.peak, x + lean * 0.25, y + form.peak - 2);
  g.quadraticCurveTo(x + width * 0.52, y + form.right, x + width * form.spread, y - 17);
  g.quadraticCurveTo(x + width * (form.spread + 0.06), y - 12, x + width * 0.62, y - 10);
  g.quadraticCurveTo(x + lean, y - 8, x - width * 0.58, y - 11);
  g.quadraticCurveTo(x - width * (form.spread + 0.04), y - 11, x - width * form.spread, y - 14);
  g.closePath(); g.fill();
  g.fillStyle = greens[1];
  g.beginPath();
  g.moveTo(x - width * 0.76, y - 15);
  g.quadraticCurveTo(x - width * 0.5, y + form.peak + 5, x + lean * 0.2, y + form.peak + 3);
  g.quadraticCurveTo(x + width * 0.56, y + form.peak + 6, x + width * 0.78, y - 15);
  g.quadraticCurveTo(x + lean, y - 12, x - width * 0.76, y - 15);
  g.closePath(); g.fill();
  for (let k = 0; k < 5; k++) {
    const offset = (k - 2) * width * 0.32;
    blob(x + lean + offset, y + form.peak * 0.68 + ((h >>> (k * 2)) % 3), 2.8 + (k % 2) * 0.4, greens[2]);
  }
}

function drawExtraAppleCrown(x, y, h, shape, dark, mid, light, applesReady) {
  const clusters = TREE_CROWNS[shape - 2];
  drawExtraTreeCrown(x, y, h, shape, dark, mid, light);
  if (!applesReady) return;
  for (let k = 0; k < clusters.length; k++) {
    if (k % 2 === shape % 2) {
      const [dx, dy] = clusters[k];
      const ax = x + dx * 0.62, ay = y + dy * 0.68 + 2;
      blob(ax, ay, 2.3, '#e74c3c');
      blob(ax - 0.7, ay - 0.7, 0.8, '#f5b7b1');
    }
  }
}

// A tree: its shadow, a bit of trunk under a crown of overlapping leafy clumps, lit from the top left.
// (#279) Felled, it falls over away from its cutter (turned about its foot), and lies there, a log with its
// crown, the crown thinning as the log's cut up
export function drawTreeArt(t) {
  if (t.fallen) { drawFallenTree(t); return; }
  drawStandingTree(t);
}

function drawFallenTree(t) {
  const fall = GAME_CONFIG.mapResources.tree.fellInTwo;
  const p = Math.min(1, (game.pathTick - (t.fallAt || 0)) / (fall.fallSeconds * 60));
  const side = Math.cos(t.fallAngle || 0) >= 0 ? 1 : -1; // (seen from above: it falls to the right or the left)
  const footX = t.x, footY = t.y + 12;
  if (p < 1) {
    // tipping over about its foot, faster as it goes
    pen().save();
    pen().translate(footX, footY); pen().rotate(side * p * p * Math.PI / 2); pen().translate(-footX, -footY);
    drawStandingTree(t, true);
    pen().restore();
  } else {
    const cut = 1 - Math.max(0, t.hp) / (GAME_CONFIG.mapResources.tree.hp * fall.logHp);
    if (t.palm) drawLyingPalmTree(t, side, footX, footY, cut);
    else drawLyingTree(t, side, footX, footY, cut);
  }
  // (the stump left at its foot is its own: game.stumps, see drawStumpArt — it outlives the log)
}

function drawLyingPalmTree(t, side, footX, footY, cut) {
  const length = 1 - 0.6 * cut;
  groundShadow(footX + side * 16 * length, footY, 20 * length, 5);
  pen().save();
  pen().globalAlpha *= cut < 0.5 ? 1 : Math.max(0, 2 * (1 - cut));
  pen().translate(footX, footY);
  pen().rotate(side * Math.PI / 2);
  pen().scale(1, length);
  pen().translate(-t.x, -(t.y + 13));
  drawPalmTree(t, treeVariant(t), true);
  pen().restore();
}

// The stump where a tree was felled: it stays till a tree grows again somewhere else (see finishHarvest)
export function drawStumpArt(st) {
  groundShadow(st.x, st.y - 2, 4, 2); // (#326: everything casts one)
  pen().fillStyle = '#6d4c2f'; pen().beginPath(); pen().ellipse(st.x, st.y, 3.5, 2.2, 0, 0, Math.PI * 2); pen().fill();
  pen().fillStyle = '#c8a46a'; pen().beginPath(); pen().ellipse(st.x, st.y - 0.6, 2.6, 1.4, 0, 0, Math.PI * 2); pen().fill();
}

// On the ground: a log along the ground from its stump, its crown at the far end squashed flat; cut up (cut,
// 0..1), the crown's lopped off first and the log gets shorter, its cut end showing
function drawLyingTree(t, side, footX, footY, cut) {
  const h = treeVariant(t), shape = treeShape(h);
  const palette = t.apple ? APPLE_TREE_PALETTES[h & 1]
    : isSavanna(t) ? ['#596a2b', '#63732e', '#81913a']
      : shape < 2 ? FALLEN_TREE_PALETTES[h % 3] : TREE_PALETTES[shape];
  const [dark, mid, light] = palette, y = footY - 2;
  const len = 24 * (1 - 0.6 * cut), x0 = footX + side * 4, x1 = x0 + side * len;
  groundShadow((x0 + x1) / 2, y + 3, len / 2 + 2, 3);
  if (cut < 0.5) {
    const cx = x0 + side * 30, a = 1 - cut * 2;
    pen().save(); pen().globalAlpha = a;
    groundShadow(cx, y + 4, 12, 5);
    if (shape < 2) {
      for (let k = 0; k < 5; k++) blob(cx + side * (k - 2) * 4, y + ((h >>> k) % 3) - 1, 6, dark);
      blob(cx, y - 1, 7, mid);
      for (let k = 0; k < 3; k++) blob(cx + side * (k * 4 - 4), y - 3 + ((h >>> (k * 4)) % 3), 3, light);
    } else {
      for (const [k, [dx, dy, radius]] of FALLEN_TREE_CROWNS[shape - 2].entries()) {
        const px = cx + side * (dx + ((h >>> (k * 3)) % 3) - 1), py = y + dy + ((h >>> (k * 4 + 2)) % 3) - 1;
        blob(px, py, radius, dark);
        blob(px - side, py - 1, radius * 0.66, mid);
        if (k % 2 === 0) blob(px - side * 2, py - 2, radius * 0.32, light);
      }
    }
    pen().restore();
  }
  const logHeight = [5, 5, 4.5, 5.7, 4.8, 5.4, 4.6][shape];
  pen().fillStyle = LOG_BARKS[shape]; pen().fillRect(Math.min(x0, x1), y - logHeight / 2, len, logHeight);
  pen().fillStyle = 'rgba(0, 0, 0, 0.25)'; pen().fillRect(Math.min(x0, x1), y + 1, len, 1.5);
  pen().strokeStyle = '#3e2723'; pen().lineWidth = 0.7;
  for (let k = 5; k < len - 2; k += 5) { const bx = x0 + side * k; pen().beginPath(); pen().moveTo(bx, y - 2); pen().lineTo(bx + side * 2, y + 1); pen().stroke(); }
  for (let k = 0; k < shape % 4; k++) {
    const bx = x0 + side * len * (0.25 + k * 0.18);
    pen().strokeStyle = LOG_BARKS[(shape + k + 1) % LOG_BARKS.length]; pen().lineWidth = 1.2;
    pen().beginPath(); pen().moveTo(bx, y); pen().lineTo(bx + side * (2 + k), y - 3 - (k % 2)); pen().stroke();
  }
  // its cut end (or the broken top before it's cut)
  pen().fillStyle = cut > 0 ? '#c8a46a' : '#6d4c2f'; pen().beginPath(); pen().ellipse(x1, y, 1.6, 2.6, 0, 0, Math.PI * 2); pen().fill();
  // logs cut off it, stacked by it
  for (let k = 0; k < Math.floor(cut * 3); k++) {
    const lx = footX - side * 8, ly = y + 6 - k * 3;
    pen().fillStyle = '#5d4037'; pen().fillRect(lx - 4, ly - 1.5, 8, 3);
    pen().fillStyle = '#c8a46a'; pen().beginPath(); pen().ellipse(lx + 4, ly, 1, 1.5, 0, 0, Math.PI * 2); pen().fill();
  }
}

function drawStandingTree(t, lying = false) {
  const h = treeVariant(t), x = t.x, y = t.y;
  if (t.palm) {
    drawPalmTree(t, h, lying);
    return;
  }
  if (isSavanna(t) && !t.apple) {
    const shape = treeShape(h);
    const width = 18 + (h >>> 4) % 5, lean = (h >>> 9) % 7 - 3;
    const greens = SAVANNA_TREE_PALETTES[(h >>> 1) % SAVANNA_TREE_PALETTES.length];
    if (!lying) groundShadow(x, y, 20, 6);
    const g = pen();
    g.fillStyle = '#67482e';
    g.beginPath();
    g.moveTo(x - 2.7, y + 14); g.lineTo(x - 1.4, y - 8);
    g.lineTo(x - width * 0.92, y - 16); g.lineTo(x - width * 0.84, y - 18);
    g.lineTo(x - 0.3, y - 11); g.lineTo(x + width * 0.86, y - 19);
    g.lineTo(x + width * 0.96, y - 17); g.lineTo(x + 1.4, y - 7);
    g.lineTo(x + 2.4, y + 14); g.closePath(); g.fill();
    g.strokeStyle = '#a27a4d'; g.lineWidth = 1;
    g.beginPath();
    g.moveTo(x - 0.6, y + 10); g.lineTo(x + 0.1, y - 8);
    g.moveTo(x - 0.4, y - 8); g.lineTo(x - width * 0.83, y - 16);
    g.moveTo(x + 0.3, y - 7); g.lineTo(x + width * 0.84, y - 17);
    g.stroke();

    if (shape >= 2) {
      drawExtraSavannaCrown(g, x, y, h, shape, width, lean, greens);
      return;
    }

    if (shape) {
      g.fillStyle = greens[0];
      g.beginPath();
      g.moveTo(x - width, y - 12);
      g.quadraticCurveTo(x - width * 0.94, y - 21, x - width * 0.48, y - 22);
      g.quadraticCurveTo(x - width * 0.28, y - 29, x + lean * 0.3, y - 26);
      g.quadraticCurveTo(x + width * 0.42, y - 29, x + width * 0.56, y - 22);
      g.quadraticCurveTo(x + width * 1.02, y - 21, x + width, y - 12);
      g.quadraticCurveTo(x + width * 0.55, y - 9, x, y - 14);
      g.quadraticCurveTo(x - width * 0.58, y - 9, x - width, y - 12);
      g.closePath(); g.fill();
      blob(x - width * 0.55, y - 17, 5.5, greens[0]);
      blob(x + width * 0.52, y - 17, 5.5, greens[0]);
      g.fillStyle = greens[1];
      g.beginPath();
      g.moveTo(x - width * 0.68, y - 15);
      g.quadraticCurveTo(x - width * 0.5, y - 23, x - width * 0.18 + lean * 0.3, y - 21);
      g.quadraticCurveTo(x + width * 0.2, y - 25, x + width * 0.68, y - 15);
      g.quadraticCurveTo(x + lean, y - 12, x - width * 0.68, y - 15);
      g.closePath(); g.fill();
      for (let k = 0; k < 5; k++) {
        blob(x + lean + (k - 2) * width * 0.28, y - 19 - ((h >>> (k + 5)) % 3), 2.8, greens[2]);
      }
      return;
    }

    // A flat, spreading crown with irregular lobes and sunlit leaf clusters.
    g.fillStyle = greens[0];
    g.beginPath();
    g.moveTo(x - width, y - 15);
    g.quadraticCurveTo(x - width * 1.08, y - 20, x - width * 0.78, y - 21);
    g.quadraticCurveTo(x - width * 0.65, y - 26, x - width * 0.28 + lean, y - 22);
    g.quadraticCurveTo(x + lean, y - 27, x + width * 0.32, y - 22);
    g.quadraticCurveTo(x + width * 0.78, y - 26, x + width, y - 19);
    g.quadraticCurveTo(x + width * 1.08, y - 15, x + width * 0.76, y - 12);
    g.quadraticCurveTo(x + width * 0.3, y - 10, x - width * 0.2 + lean, y - 12);
    g.quadraticCurveTo(x - width * 0.74, y - 10, x - width, y - 15);
    g.closePath(); g.fill();
    for (let k = 0; k < 5; k++) {
      const offset = (k - 2) * width * 0.34;
      const radius = 4.5 + ((h >>> (k + 3)) % 3) * 0.6;
      blob(x + lean + offset, y - 18 - ((h >>> (k + 8)) % 2), radius, greens[0]);
    }
    g.fillStyle = greens[1];
    g.beginPath();
    g.moveTo(x - width * 0.78, y - 17);
    g.quadraticCurveTo(x - width * 0.58, y - 22, x - width * 0.25 + lean, y - 19);
    g.quadraticCurveTo(x + lean, y - 24, x + width * 0.3, y - 19);
    g.quadraticCurveTo(x + width * 0.7, y - 22, x + width * 0.8, y - 17);
    g.quadraticCurveTo(x + lean, y - 14, x - width * 0.78, y - 17);
    g.closePath(); g.fill();
    g.fillStyle = greens[2];
    for (let k = 0; k < 4; k++) {
      blob(x + lean - width * 0.48 + k * width * 0.31 + ((h >>> (k * 4)) % 3), y - 20 + (k % 2), 2.8, greens[2]);
    }
    return;
  }
  const shape = treeShape(h);
  const [dark, mid, light] = treePalette(t, h);
  if (!lying) groundShadow(x, y, shape ? 18 : 17, 8);
  const g = pen();
  if (!t.apple && shape >= 2) {
    const lean = ((h >>> 8) % 5) - 2;
    g.fillStyle = LOG_BARKS[shape];
    g.beginPath();
    g.moveTo(x - 2.7, y + 13); g.lineTo(x - 1.8 + lean, y - 11);
    g.lineTo(x + lean, y - 17 - shape % 3); g.lineTo(x + 2.2 + lean, y - 11);
    g.lineTo(x + 2.7, y + 13); g.closePath(); g.fill();
    g.strokeStyle = '#98714a'; g.lineWidth = 0.9;
    g.beginPath(); g.moveTo(x - 0.5, y + 9); g.lineTo(x + lean * 0.5, y - 14 - shape % 3); g.stroke();
    drawExtraTreeCrown(x + lean, y, h, shape, dark, mid, light);
    return;
  }
  g.fillStyle = '#5d4037';
  g.beginPath();
  if (shape) {
    g.moveTo(x - 2.7, y + 13); g.lineTo(x - 1.8, y - 12);
    g.lineTo(x - 13, y - 18); g.lineTo(x - 11.5, y - 20);
    g.lineTo(x - 0.5, y - 15); g.lineTo(x + 9, y - 24);
    g.lineTo(x + 10.5, y - 22); g.lineTo(x + 1.5, y - 13);
  } else {
    g.moveTo(x - 2.5, y + 13); g.lineTo(x - 1.5, y - 4);
    g.lineTo(x - 12, y - 12); g.lineTo(x - 10.5, y - 14);
    g.lineTo(x - 0.4, y - 7); g.lineTo(x + 9.5, y - 15);
    g.lineTo(x + 11, y - 13); g.lineTo(x + 1.5, y - 5);
  }
  g.lineTo(x + 2.5, y + 13); g.closePath(); g.fill();
  g.strokeStyle = '#98714a'; g.lineWidth = 0.9;
  g.beginPath();
  g.moveTo(x - 0.5, y + 9); g.lineTo(x, y - (shape ? 17 : 6));
  g.moveTo(x - 0.3, y - (shape ? 14 : 6)); g.lineTo(x - (shape ? 11 : 9), y - (shape ? 19 : 12));
  g.moveTo(x + 0.4, y - (shape ? 13 : 5)); g.lineTo(x + (shape ? 8 : 9), y - (shape ? 22 : 13));
  g.stroke();
  if (t.apple && shape >= 2) {
    drawExtraAppleCrown(x, y, h, shape, dark, mid, light, t.applesReady);
    return;
  }
  if (t.apple) {
    g.fillStyle = dark;
    g.beginPath();
    g.moveTo(x - 15, y - 5);
    g.quadraticCurveTo(x - 20, y - 10, x - 16, y - 17);
    g.quadraticCurveTo(x - 14, y - 24, x - 7, y - 23);
    g.quadraticCurveTo(x - 3, y - 29, x + 3, y - 25);
    g.quadraticCurveTo(x + 11, y - 27, x + 14, y - 19);
    g.quadraticCurveTo(x + 21, y - 15, x + 16, y - 7);
    g.quadraticCurveTo(x + 10, y - 2, x + 2, y - 6);
    g.quadraticCurveTo(x - 7, y - 2, x - 15, y - 5);
    g.closePath(); g.fill();
    blob(x - 11, y - 15, 6, dark);
    blob(x + 10, y - 15, 6.5, dark);
    blob(x - 7, y - 11, 6.5, mid);
    blob(x + 5, y - 12, 7, mid);
    blob(x - 1, y - 19 + (shape ? -1 : 0), 7.5, mid);
    blob(x - 8, y - 19, 3.8, light);
    blob(x + 3 + shape * 2, y - 22, 3.6, light);
    blob(x + 11, y - 10, 3.2, light);
  } else if (shape) {
    g.fillStyle = dark;
    g.beginPath();
    g.moveTo(x - 18, y - 6);
    g.quadraticCurveTo(x - 22, y - 15, x - 14, y - 21);
    g.quadraticCurveTo(x - 8, y - 27, x, y - 25);
    g.quadraticCurveTo(x + 8, y - 29, x + 12, y - 21);
    g.quadraticCurveTo(x + 20, y - 17, x + 16, y - 7);
    g.quadraticCurveTo(x + 9, y - 3, x, y - 8);
    g.quadraticCurveTo(x - 9, y - 3, x - 18, y - 6);
    g.closePath(); g.fill();
    blob(x - 10, y - 13, 6, dark);
    blob(x + 10, y - 13, 6, dark);
    blob(x - 7, y - 10, 7, mid);
    blob(x + 7, y - 10, 7, mid);
    blob(x, y - 17, 8, mid);
    blob(x - 5, y - 18, 3.8, light);
    blob(x + 4, y - 21, 3.6, light);
    blob(x + 10, y - 10, 3.4, light);
  } else {
    // Layered, irregular leaf clumps and small highlights match the savanna trees' painted canopy style.
    blob(x - 8, y - 8, 7.5, dark);
    blob(x + 8, y - 8, 7.5, dark);
    blob(x - 7, y - 1, 7.5, dark);
    blob(x + 7, y - 1, 7.5, dark);
    blob(x, y - 5, 10, mid);
    blob(x - 5, y - 8, 4.5, light);
    blob(x + 2 + ((h >>> 4) % 3), y - 10 + ((h >>> 6) % 2), 4.2, light);
    blob(x + 6, y - 3, 3.8, light);
  }
  if (t.apple && t.applesReady) {
    const fruit = shape ? [[-10, -15], [2, -23], [12, -16], [-5, -8], [7, -8]] : [[-11, -13], [1, -20], [11, -15], [-5, -7], [7, -7]];
    for (const [ax, ay] of fruit) { blob(x + ax, y + ay, 2.3, '#e74c3c'); blob(x + ax - 0.7, y + ay - 0.7, 0.8, '#f5b7b1'); }
  }
}

function drawPalmTree(t, h, lying) {
  const { x, y } = t, shape = h % PALM_STYLES.length, style = PALM_STYLES[shape], lean = style.lean;
  const crownX = x + lean, crownY = y - style.height;
  const g = pen();
  if (!lying) groundShadow(x, y + 2, 11, 6);

  g.fillStyle = '#795332';
  g.beginPath();
  g.moveTo(x - 2.8, y + 13); g.lineTo(x - 1.8 + lean, crownY);
  g.lineTo(x + 1.2 + lean, crownY); g.lineTo(x + 2.8, y + 13);
  g.closePath(); g.fill();
  g.strokeStyle = '#ad8050'; g.lineWidth = 1;
  g.beginPath(); g.moveTo(x - 0.4, y + 8); g.lineTo(crownX, crownY + 3); g.stroke();
  for (let band = 0; band < 4; band++) {
    const by = y + 7 - band * 6;
    g.strokeStyle = band % 2 ? '#553b29' : '#9a7046';
    g.beginPath(); g.moveTo(x - 2 + lean * (band / 4), by); g.lineTo(x + 2 + lean * (band / 4), by - 0.5); g.stroke();
  }

  const fronds = style.fronds, dark = style.dark, light = style.light;
  for (let i = 0; i < fronds.length; i++) {
    const angle = fronds[i], length = style.length + ((h >>> (i + 3)) % 4);
    const tipX = crownX + Math.cos(angle) * length;
    const tipY = crownY + Math.sin(angle) * length * 0.68;
    g.strokeStyle = dark; g.lineWidth = 2;
    g.beginPath(); g.moveTo(crownX, crownY);
    g.quadraticCurveTo(crownX + Math.cos(angle) * length * 0.62, crownY - 5, tipX, tipY); g.stroke();
    g.strokeStyle = light; g.lineWidth = 1;
    for (let leaf = 1; leaf <= 5; leaf++) {
      const part = leaf / 6, px = crownX + (tipX - crownX) * part, py = crownY + (tipY - crownY) * part;
      const reach = length * (0.25 + 0.2 * (1 - part));
      const side = angle + Math.PI / 2;
      for (const sign of [-1, 1]) {
        g.beginPath(); g.moveTo(px, py);
        g.lineTo(px + Math.cos(side) * reach * sign, py + Math.sin(side) * reach * sign * 0.62 + 2);
        g.stroke();
      }
    }
  }
  blob(crownX, crownY, 2.6, '#a7c95b');
  if (t.coconutsReady) {
    for (const [cx, cy] of [[-2, 4], [2, 5], [0, 7]]) {
      blob(crownX + cx, crownY + cy, 2.1, '#5d3b20');
      blob(crownX + cx - 0.6, crownY + cy - 0.7, 0.7, '#b88750');
    }
  }
}

// A sapling: a thin stem, a few leaves
export function drawSaplingArt(t) {
  const x = t.x, y = t.y;
  groundShadow(x, y + 3, 5, 3);
  pen().strokeStyle = '#6d4c2f'; pen().lineWidth = 2; pen().beginPath(); pen().moveTo(x, y + 8); pen().lineTo(x, y - 4); pen().stroke();
  for (const [lx, ly, a] of [[-4, -4, -0.6], [4, -5, 0.6], [0, -8, 0]]) {
    pen().fillStyle = '#2ecc71'; pen().beginPath(); pen().ellipse(x + lx, y + ly, 4, 2.2, a, 0, Math.PI * 2); pen().fill();
  }
}

// A cactus: a ribbed column with two arms going up, rounded ends, little spines
export function drawCactusArt(c) {
  const h = variant(c), x = c.x, y = c.y, flip = h % 2 ? 1 : -1;
  groundShadow(x, y + 6, 8, 4);
  const limb = (x0, y0, w, len) => { pen().fillStyle = '#2f8f46'; pen().beginPath(); pen().roundRect(x0 - w / 2, y0 - len, w, len, w / 2); pen().fill(); pen().strokeStyle = '#1e6b33'; pen().lineWidth = 1; pen().stroke(); };
  limb(x, y + 13, 8, 26);
  // the arms: out, then up
  pen().fillStyle = '#2f8f46'; pen().fillRect(x + flip * 3, y - 1, flip * 7, 4); pen().fillRect(x - flip * 3, y + 4, -flip * 6, 4);
  limb(x + flip * 10, y + 3, 5, 11);
  limb(x - flip * 9, y + 8, 5, 9);
  pen().strokeStyle = '#b7e08a'; pen().lineWidth = 1; pen().beginPath(); pen().moveTo(x - 1.5, y - 10); pen().lineTo(x - 1.5, y + 11); pen().stroke();
  pen().fillStyle = '#e8f6d4';
  for (let k = 0; k < 6; k++) pen().fillRect(x + (k % 2 ? 3 : -4), y - 9 + k * 3.5, 1, 1);
}

// A boulder: a rounded, uneven stone, lighter on top, a crack, sometimes moss
export function drawBoulderArt(b) {
  const h = variant(b), x = b.x, y = b.y;
  groundShadow(x, y + 2, 12, 8);
  const pts = [];
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2, rr = 10 + ((h >>> (k * 2)) % 4) - 1;
    pts.push([x + Math.cos(a) * rr * 1.1, y + Math.sin(a) * rr * 0.9]);
  }
  pen().fillStyle = '#7f8c8d'; pen().strokeStyle = '#4d5656'; pen().lineWidth = 1.5;
  pen().beginPath(); pts.forEach(([px, py], i) => (i ? pen().lineTo(px, py) : pen().moveTo(px, py))); pen().closePath(); pen().fill(); pen().stroke();
  pen().fillStyle = '#a4b0b5'; pen().beginPath(); pen().ellipse(x - 2, y - 4, 7, 4, -0.3, 0, Math.PI * 2); pen().fill();
  pen().strokeStyle = 'rgba(0, 0, 0, 0.3)'; pen().lineWidth = 1;
  pen().beginPath(); pen().moveTo(x + 2, y - 1); pen().lineTo(x + 5, y + 3); pen().lineTo(x + 4, y + 7); pen().stroke();
  if (h % 3 === 0) { pen().fillStyle = 'rgba(80, 140, 60, 0.7)'; pen().beginPath(); pen().ellipse(x - 6, y + 4, 4, 2.5, 0.4, 0, Math.PI * 2); pen().fill(); }
}

export function drawRuinWallArt(w, links = 0) {
  const desertVariant = Number.isInteger(w.ruinDesertVariant) ? w.ruinDesertVariant : null;
  drawStoneWall(w.x, w.y, links, desertVariant);
  const h = variant(w), x = w.x, y = w.y, g = pen();
  const cracks = [
    [[-4, -8], [-1, -3], [-3, 1]],
    [[4, -9], [1, -4], [4, 0]],
    [[-5, 4], [-1, 1], [2, 7]],
    [[5, 5], [2, 1], [4, -3]]
  ];
  g.save();
  g.strokeStyle = desertVariant === null
    ? 'rgba(31, 37, 38, 0.62)'
    : desertVariant === 0 ? 'rgba(110, 79, 43, 0.62)' : 'rgba(104, 57, 38, 0.62)';
  g.lineWidth = 0.8;
  g.beginPath();
  cracks[h % cracks.length].forEach(([dx, dy], i) => i
    ? g.lineTo(x + dx, y + dy)
    : g.moveTo(x + dx, y + dy));
  g.stroke();
  if (h % 3 === 0) {
    g.fillStyle = 'rgba(34, 39, 39, 0.26)';
    g.fillRect(x + (h % 2 ? 3 : -6), y + 3, 3, 4);
  }
  if (desertVariant !== null) {
    g.strokeStyle = desertVariant === 0 ? 'rgba(115, 82, 45, 0.72)' : 'rgba(105, 61, 40, 0.72)';
    g.lineWidth = 0.8;
    g.beginPath();
    if (desertVariant === 0) {
      g.moveTo(x - 3, y - 5); g.lineTo(x, y - 7); g.lineTo(x + 3, y - 5);
      g.lineTo(x, y - 3); g.closePath();
    } else {
      g.moveTo(x - 4, y - 5); g.lineTo(x + 4, y - 5);
      g.moveTo(x - 3, y - 2); g.lineTo(x + 3, y - 2);
    }
    g.stroke();
  }
  if (w.ruinMossy) {
    const side = h % 2 ? -1 : 1;
    g.fillStyle = '#4d633d';
    g.beginPath(); g.ellipse(x + side * 3, y - 7, 4.5, 2.4, -0.2, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#78834d';
    g.beginPath(); g.ellipse(x + side * 4, y - 8, 2.2, 1.2, 0.1, 0, Math.PI * 2); g.fill();
  }
  g.restore();
}

// A tuft of tall grass: curved blades in a few greens, now and then a small flower
export function drawGrassArt(g) {
  const h = variant(g), x = g.x, y = g.y;
  groundShadow(x, y - 2, 8, 2.8); // (#326)
  const greens = isSavanna(g)
    ? ['#9a934f', '#817e45', '#b5ad69']
    : ['#66814a', '#4f6c3c', '#879c5c'];
  pen().lineWidth = 1.6; pen().lineCap = 'round';
  for (let k = 0; k < 7; k++) {
    const bx = x - 7 + k * 2.3, top = y - 7 - ((h >>> (k + 3)) % 6), lean = (((h >>> k) % 5) - 2) * 1.6 + (still ? 0 : fixedSway !== null ? fixedSway * (y + 7 - top) / 10 : windSway(bx, y, y + 7 - top)); // (in the wind, #308)
    pen().strokeStyle = greens[(h >>> (k * 2)) % 3];
    pen().beginPath(); pen().moveTo(bx, y + 7); pen().quadraticCurveTo(bx + lean * 0.3, y, bx + lean, top); pen().stroke();
  }
  pen().lineCap = 'butt';
  if (h % 4 === 0) { blob(x + 4, y - 9, 1.8, '#f9e79f'); blob(x + 4, y - 9, 0.8, '#e67e22'); }
}

// A berry bush: leafy clumps round a darker middle, blue berries on it
export function drawBushArt(b) {
  const h = variant(b), x = b.x, y = b.y;
  groundShadow(x, y + 2, 11, 7);
  const savanna = isSavanna(b);
  const dark = savanna ? '#6d7930' : '#1e824c', mid = savanna ? '#596c28' : '#196f3d', light = savanna ? '#91a13c' : '#28a060';
  for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2 + (h % 5) * 0.2; blob(x + Math.cos(a) * 6, y + Math.sin(a) * 5, 6, dark); }
  blob(x, y, 7, mid);
  blob(x - 3, y - 3, 3.5, light);
  for (const [bx, by] of [[-5, -3], [4, -2], [1, 4], [-2, 2], [6, 3]]) { blob(x + bx, y + by, 2.4, '#5b6ee1'); blob(x + bx - 0.7, y + by - 0.7, 0.8, '#aab6fb'); }
}

// A fallen twig: its length, angle, bark and forks vary by the tile it lies on
export function drawStickArt(st) {
  const h = variant(st), x = st.x, y = st.y, g = pen();
  const length = 9 + (h >>> 3) % 6, angle = ((h >>> 7) % 9 - 4) * 0.13;
  const bark = ['#8e5a2b', '#79502e', '#a16a38', '#704522'][(h >>> 12) % 4];
  groundShadow(x, y - 3, 7, 2); // (#326)
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  g.lineCap = 'round';
  g.strokeStyle = bark;
  g.lineWidth = 1.5 + (h >>> 15) % 3 * 0.35;
  g.beginPath();
  g.moveTo(-length / 2, 1 + (h >>> 18) % 3);
  g.lineTo(length / 2, -1 - (h >>> 20) % 3);
  g.stroke();
  g.lineWidth = 1.2;
  g.beginPath();
  g.moveTo(-length * 0.12, 0);
  g.lineTo(-length * 0.26, -3 - (h >>> 22) % 3);
  if (h & 1) {
    g.moveTo(length * 0.2, -1);
    g.lineTo(length * 0.34, -4 - (h >>> 24) % 3);
  }
  g.stroke();
  g.strokeStyle = 'rgba(220, 170, 105, 0.55)';
  g.lineWidth = 0.7;
  g.beginPath();
  g.moveTo(-length / 2 + 2, 1 + (h >>> 18) % 3 - 0.6);
  g.lineTo(length / 2 - 2, -1 - (h >>> 20) % 3 - 0.6);
  g.stroke();
  g.restore();
}

// A piece of a felled tree's log (#298): a short length of trunk, bark lines, its cut ends pale
export function drawLogArt(lg) {
  const x = lg.x, y = lg.y, w = 11;
  groundShadow(x, y + 3, 7, 2.5);
  pen().fillStyle = '#5d4037'; pen().fillRect(x - w / 2, y - 2.5, w, 5);
  pen().fillStyle = 'rgba(0, 0, 0, 0.25)'; pen().fillRect(x - w / 2, y + 1, w, 1.5);
  pen().strokeStyle = '#3e2723'; pen().lineWidth = 0.7;
  for (const k of [-2, 2]) { pen().beginPath(); pen().moveTo(x + k, y - 2); pen().lineTo(x + k + 1.5, y + 1); pen().stroke(); }
  for (const ex of [x - w / 2, x + w / 2]) { pen().fillStyle = '#c8a46a'; pen().beginPath(); pen().ellipse(ex, y, 1.4, 2.5, 0, 0, Math.PI * 2); pen().fill(); }
}

export function drawRaftWreckArt(wreck) {
  const g = pen(), x = wreck.x, y = wreck.y;
  groundShadow(x, y + 3, 15, 7);
  g.save();
  g.translate(x, y);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  const plank = (x1, y1, x2, y2, width = 5) => {
    g.strokeStyle = '#6d4520'; g.lineWidth = width + 1.5;
    g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
    g.strokeStyle = '#a47148'; g.lineWidth = width;
    g.beginPath(); g.moveTo(x1, y1 - 0.4); g.lineTo(x2, y2 - 0.4); g.stroke();
  };
  // Split slats and snapped crossbeams retain the shape and palette of an intact raft.
  for (const [px, top, split, bottom] of [
    [-10, -9, -1, 7], [-4, -10, -3, 8], [3, -8, 2, 10], [10, -9, -2, 6]
  ]) {
    plank(px, top, px, split);
    plank(px + (px < 0 ? -1.5 : 1.5), split + 3, px + (px < 0 ? -1.5 : 1.5), bottom, 4);
  }
  for (const [x1, y, x2] of [
    [-13, -8, -4], [1, -7, 13], [-12, 8, -2], [4, 7, 12]
  ]) {
    plank(x1, y, x2, y + (x1 < 0 ? -1 : 1), 3);
  }
  g.strokeStyle = '#5d351d'; g.lineWidth = 1.3;
  for (const [px, py, dx, dy] of [[-5, -2, -2, -2], [4, 2, 2, 2], [10, -1, 2, -1]]) {
    g.beginPath(); g.moveTo(px, py); g.lineTo(px + dx, py + dy); g.stroke();
  }
  g.restore();
}

// Pebbles: a small cluster of varied stones, lit from above
export function drawPebblesArt(pe) {
  const h = variant(pe), x = pe.x, y = pe.y, g = pen();
  const layouts = [
    [[-3, 0, 2.8, 2], [3, 2, 2, 1.5], [1, -3, 1.8, 1.4]],
    [[-4, 2, 2.3, 1.8], [0, -2, 3, 2], [4, 1, 1.6, 1.4]],
    [[-3, -2, 2, 1.6], [1, 2, 3, 2], [4, -3, 1.7, 1.3], [-4, 4, 1.4, 1.2]],
    [[-4, 0, 2.5, 1.7], [1, -3, 2, 1.4], [3, 3, 2.7, 1.8]],
    [[-2, 3, 2.8, 1.8], [2, -2, 2.4, 2], [-5, -2, 1.6, 1.3], [5, 2, 1.3, 1]],
    [[-4, -3, 1.8, 1.4], [0, 0, 3, 2], [4, 3, 2, 1.5]],
    [[-3, 3, 2.3, 1.7], [3, -2, 2.8, 1.9], [0, -4, 1.5, 1.2], [4, 4, 1.3, 1]],
    [[-4, 1, 2, 1.5], [0, -3, 2.5, 1.8], [4, 1, 2.5, 1.8]]
  ];
  const stones = layouts[h % layouts.length];
  const colors = [['#95a5a6', '#d0d3d4'], ['#858f91', '#c4ccce'], ['#a1a7a5', '#e0dfd7'], ['#777f82', '#b9c1c2']];
  const [stoneColor, lightColor] = colors[(h >>> 4) % colors.length];
  groundShadow(x, y - 3, 5, 2); // (#326: by the sun, as the rest)
  const shadows = new Path2D();
  for (let i = 0; i < stones.length; i++) {
    const [px, py, rx, ry] = stones[i], rotation = ((h >>> (i * 3 + 8)) % 5 - 2) * 0.12;
    shadows.ellipse(x + px + 1, y + py + 1, rx, ry, rotation, 0, Math.PI * 2);
  }
  drawShadowPath(g, shadows, 0.25);
  for (let i = 0; i < stones.length; i++) {
    const [px, py, rx, ry] = stones[i], rotation = ((h >>> (i * 3 + 8)) % 5 - 2) * 0.12;
    g.fillStyle = stoneColor;
    g.beginPath(); g.ellipse(x + px, y + py, rx, ry, rotation, 0, Math.PI * 2); g.fill();
    g.fillStyle = lightColor;
    g.beginPath(); g.ellipse(x + px - rx * 0.2, y + py - ry * 0.3, rx * 0.45, ry * 0.35, rotation, 0, Math.PI * 2); g.fill();
  }
}

// A farm plot: dark, watered soil and scattered fertiliser granules; wheat and rice grow from shoots
// to grain heads
export function drawFarmPlotArt(f) {
  const c = pen(), x = f.x, y = f.y, g = Math.max(0, Math.min(100, f.growth || 0)) / 100;
  const rice = f.crop === 'rice', time = animationTime(), ripe = g >= 1, tall = 2 + 7 * g;
  c.fillStyle = f.watered ? '#4a3020' : '#5c4033'; c.fillRect(x - 13, y - 13, 26, 26);
  c.strokeStyle = 'rgba(0, 0, 0, 0.3)'; c.lineWidth = 1;
  c.beginPath();
  for (let k = -9; k <= 9; k += 6) { c.moveTo(x - 12, y + k); c.lineTo(x + 12, y + k); }
  c.stroke();

  if (rice) {
    c.strokeStyle = ripe ? '#5e8a3c' : g > 0.6 ? '#85b957' : '#39a868'; c.lineWidth = 1.1;
    c.beginPath();
    /** @type {number[] | null} */
    const heads = ripe ? [] : null;
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 4; col++) {
        const sx = x - 9 + col * 6, sy = y - 8 + row * 6, bend = windVector(sx, sy, tall, time);
        const headX = sx + bend.x, headY = sy + 2 - tall + bend.y;
        c.moveTo(sx, sy + 2);
        c.quadraticCurveTo(sx + bend.x * 0.3, sy + 2 - tall * 0.6 + bend.y * 0.6, headX, headY);
        if (g > 0.2) {
          c.moveTo(sx, sy + 2);
          c.quadraticCurveTo(sx - 2, sy + 2 - tall * 0.35, sx - (1.5 + g * 1.5), sy + 2 - tall * 0.65);
          c.moveTo(sx, sy + 2);
          c.quadraticCurveTo(sx + 2, sy + 2 - tall * 0.35, sx + (1.5 + g * 1.5), sy + 2 - tall * 0.65);
        }
        if (heads) {
          c.moveTo(headX, headY);
          c.quadraticCurveTo(headX + 1.5, headY + 0.5, headX + 1.8, headY + 3);
          heads.push(headX, headY);
        }
      }
    }
    c.stroke();
    if (heads) {
      c.fillStyle = '#7fae48';
      c.beginPath();
      for (let i = 0; i < heads.length; i += 2) {
        const hx = heads[i], hy = heads[i + 1];
        for (let grain = 0; grain < 3; grain++) {
          const gx = hx + 1.8 + (grain % 2 ? 0.7 : -0.6), gy = hy + 1 + grain * 1.2;
          c.moveTo(gx + 0.9, gy);
          c.ellipse(gx, gy, 0.9, 1.3, 0.3, 0, Math.PI * 2);
        }
      }
      c.fill();
    }
  } else {
    c.strokeStyle = ripe ? '#d4ac0d' : g > 0.6 ? '#9acd32' : '#2ecc71'; c.lineWidth = 1.2;
    c.beginPath();
    /** @type {number[] | null} */
    const heads = ripe || g > 0.6 ? [] : null;
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 4; col++) {
        const sx = x - 9 + col * 6, sy = y - 8 + row * 6, bend = windVector(sx, sy, tall, time);
        const headX = sx + bend.x, headY = sy + 2 - tall + bend.y;
        c.moveTo(sx, sy + 2);
        c.quadraticCurveTo(sx + bend.x * 0.3, sy + 2 - tall * 0.6 + bend.y * 0.6, headX, headY);
        if (heads) heads.push(headX, headY, bend.x * 0.08);
      }
    }
    c.stroke();
    if (heads) {
      c.fillStyle = ripe ? '#f4d03f' : '#c5e384';
      c.beginPath();
      for (let i = 0; i < heads.length; i += 3) {
        const hx = heads[i], hy = heads[i + 1] - 1;
        c.moveTo(hx + 1.4, hy);
        c.ellipse(hx, hy, 1.4, 2.6, heads[i + 2], 0, Math.PI * 2);
      }
      c.fill();
    }
  }
  if (f.fertilized) {
    c.fillStyle = '#e0b56d'; c.strokeStyle = '#6d4c2a'; c.lineWidth = 0.6;
    for (const [dx, dy, rx, ry, rotation] of [
      [-9, -9, 1.2, 0.9, -0.3], [-2, -8, 0.9, 1.2, 0.4], [7, -5, 0.8, 1.1, -0.5],
      [-6, -1, 1.1, 0.8, 0.2], [4, 2, 0.9, 1.1, -0.4], [-9, 7, 0.8, 1, 0.3],
      [-1, 6, 1.2, 0.8, -0.2], [8, 9, 1.1, 0.9, 0.5]
    ]) {
      c.beginPath(); c.ellipse(x + dx, y + dy, rx, ry, rotation, 0, Math.PI * 2); c.fill(); c.stroke();
    }
  }
}
