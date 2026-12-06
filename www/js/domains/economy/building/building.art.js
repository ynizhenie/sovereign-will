// What the buildings look like (#251): seen from above and a little from the front, a soft shadow under each,
// a roof with its ridge and a front wall where they have them, darker outlines. One tile is 30 px; the town
// hall stands on 2×2 and is no longer round: the humans' a timber hall, the undead's a fenced graveyard with
// a crypt, the demons' an obsidian gate with fire in it.

import { animationTimeMs, ctx } from '../../../engine/platform/index.js';
import { getSettlerColor, getTownHallFaction } from '../../factions/index.js';
import { drawShadowPath, getSun } from '../../world/index.js';

const rect = (x, y, w, h, fill, stroke, lw = 1) => {
  ctx.fillStyle = fill; ctx.fillRect(x, y, w, h);
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.strokeRect(x + lw / 2, y + lw / 2, w - lw, h - lw); }
};
const poly = (points, fill, stroke, lw = 1) => {
  ctx.beginPath(); points.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py))); ctx.closePath();
  ctx.fillStyle = fill; ctx.fill();
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
};
const line = (x0, y0, x1, y1, color, lw = 1) => { ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); };

// A soft shadow cast away from the sun (#307: by the time of day, getSun), long in the morning and evening
export function shadow(x, y, w, h, r = 4) {
  const sun = getSun(), H = h * 0.35, ox = sun.dx * H, oy = sun.dy * H;
  const path = new Path2D();
  const sx = x - w / 2 + Math.min(0, ox) + Math.max(0, ox) * 0.5, sy = y - h / 2 + oy, sw = w + Math.abs(ox) * 0.5;
  path.roundRect(sx, sy, sw, h, r);
  // (its shape and place as a number, the sun's part left out: the shadows' picture is made again when it changes, see drawShadowPath)
  drawShadowPath(ctx, path, sun.alpha, false, (Math.round(x * 4) * 7 + Math.round(y * 4) * 13 + w * 101 + h * 1009 + r * 10007) | 0);
}

// A house seen from above at a slant: a pitched roof (its far half lighter), its front wall below with a door
function house(x, y, w, h, { roof, roofDark, wall, wallDark, door = '#3e2723' }) {
  shadow(x, y, w, h);
  const top = y - h / 2, wallH = Math.round(h * 0.32), roofH = h - wallH;
  // the front wall
  rect(x - w / 2, top + roofH, w, wallH, wall, wallDark);
  rect(x - 3, top + roofH + 2, 6, wallH - 2, door);
  // the roof: two slopes, the ridge across, eaves over the wall
  poly([[x - w / 2 - 1, top + roofH / 2], [x + w / 2 + 1, top + roofH / 2], [x + w / 2 + 1, top + roofH + 1], [x - w / 2 - 1, top + roofH + 1]], roofDark);
  poly([[x - w / 2 - 1, top], [x + w / 2 + 1, top], [x + w / 2 + 1, top + roofH / 2], [x - w / 2 - 1, top + roofH / 2]], roof);
  line(x - w / 2 - 1, top + roofH / 2, x + w / 2 + 1, top + roofH / 2, 'rgba(0, 0, 0, 0.35)', 1.5);
  for (let k = 1; k < 4; k++) line(x - w / 2 + (w * k) / 4, top + 1, x - w / 2 + (w * k) / 4, top + roofH, 'rgba(0, 0, 0, 0.12)', 1);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)'; ctx.lineWidth = 1; ctx.strokeRect(x - w / 2 - 0.5, top - 0.5, w + 1, roofH + 1.5);
}

// ---- Walls and doors

// (#326) A wall's neighbours as bits: 1 north, 2 east, 4 south, 8 west. A piece draws a post and an arm towards
// each neighbour (a straight run, a corner, a T, a cross; a lone one is a post), a door sits in the run.
export const LINK = { n: 1, e: 2, s: 4, w: 8 };
const ARMS = [[LINK.n, 0, -1], [LINK.e, 1, 0], [LINK.s, 0, 1], [LINK.w, -1, 0]];

/** @typedef {{ x: number, y: number, type: string, mask: number, open?: number, swing?: { x: number, y: number } }} WallShadowPiece */
// A piece's shadow shape, round its middle: its rectangles, each [x, y, w, h], turned by a matrix where it's turned (a door)
/** @param {WallShadowPiece} piece @returns {{ m: DOMMatrix | null, rects: number[][] }[]} */
export function wallShadowShape(piece) {
  const wall = piece.type === 'wall_wood' || piece.type === 'wall_stone';
  const door = piece.type === 'door' || piece.type === 'iron_door';
  /** @type {number[][]} */
  const rects = [];
  if (wall) {
    rects.push([-7, -11, 14, 24]);
    for (const [bit, dx, dy] of ARMS) {
      if (!(piece.mask & bit)) continue;
      if (dy) {
        for (let k = 0; k < 3; k++) rects.push([-7, dy * (9 + k * 6) - 3.5, 14, 7]);
      } else {
        for (let k = 0; k < 3; k++) rects.push([dx * (8 + k * 5.5) - 2.75, -12, 5.5, 25]);
      }
    }
    return [{ m: null, rects }];
  }
  if (door) {
    const vertical = (piece.mask & (LINK.n | LINK.s)) && !(piece.mask & (LINK.e | LINK.w));
    const orientation = new DOMMatrix().rotate(vertical ? 90 : 0);
    const along = vertical ? [piece.mask & LINK.s, piece.mask & LINK.n] : [piece.mask & LINK.w, piece.mask & LINK.e];
    for (const [connected, dx] of along.map((value, i) => [value, i ? 1 : -1])) {
      if (connected) rects.push([dx < 0 ? -15 : 11, -7, 4, 14]);
    }
    rects.push([-15, -9, 5, 18], [10, -9, 5, 18]);
    const swing = piece.swing || { x: 0, y: 1 };
    const yAxis = vertical ? { x: -1, y: 0 } : { x: 0, y: 1 };
    const sign = swing.x * yAxis.x + swing.y * yAxis.y >= 0 ? 1 : -1;
    const open = piece.open || 0, leaf = open < 0.98 ? 20 - open * 6 : 14;
    const leafTransform = orientation.multiply(new DOMMatrix().translate(-10, 0).rotate(sign * open * 0.46 * 180 / Math.PI));
    return [{ m: orientation, rects }, { m: leafTransform, rects: [[0, -3, leaf, 6]] }];
  }
  rects.push([-8, -8, 16, 16]);
  for (const [bit, dx, dy] of ARMS) {
    if (!(piece.mask & bit)) continue;
    if (dy) rects.push([-7, dy < 0 ? -15 : 7, 14, 8]);
    else rects.push([dx < 0 ? -15 : 7, -7, 8, 14]);
  }
  return [{ m: null, rects }];
}

// The pieces' shapes where they stand, the walls' (10 high) and the doors' (8): put together again only when the
// pieces in view change or a door moves, not every frame; the sun moves them along as it goes. One kept a caller and
// its doors apart: the walls' shapes stay while a door swings (a fight at the gate moved one a frame, and every wall
// in view was put together again a frame), and the ruins' walls, drawn after the buildings', don't put out theirs
/** @typedef {{ key: number, count: number, shapes: { x: number, y: number, tall: boolean, parts: { m: DOMMatrix | null, rects: number[][] }[] }[], dx: number, dy: number, shadow: Path2D | null }} WallShadowShapes */
/** @type {Map<string, WallShadowShapes>} */
const wallShadowShapes = new Map();
const WALL_KINDS = ['wall_wood', 'wall_stone', 'door', 'iron_door'];

// Each rectangle into the path as a closed shape of its own, its corners worked out here (put together with addPath
// and roundRect, the pieces' paths joined a shape to the world's corner in Chrome: a wide shadow from the map's top
// left to a stone wall standing near wooden ones)
/** @param {Path2D} path @param {number} ox @param {number} oy @param {DOMMatrix | null} m @param {number[]} r */
function addRect(path, ox, oy, m, [x, y, w, h]) {
  const corners = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  corners.forEach(([cx, cy], i) => {
    const px = m ? m.a * cx + m.c * cy + m.e : cx, py = m ? m.b * cx + m.d * cy + m.f : cy;
    if (i === 0) path.moveTo(ox + px, oy + py); else path.lineTo(ox + px, oy + py);
  });
  path.closePath();
}

// Fill one combined silhouette so connected wall sections do not darken each other's shadows (the walls' and the
// doors' fall into the same picture of the shadows, one black over the other: no darker where they meet)
/** @param {WallShadowPiece[]} pieces @param {string} [slot] */
export function drawWallShadows(pieces, slot = 'buildings') {
  if (!pieces.length) return;
  /** @type {WallShadowPiece[]} */
  const still = [], doors = [];
  for (const piece of pieces) (piece.type === 'door' || piece.type === 'iron_door' ? doors : still).push(piece);
  for (const shadow of [wallShadowPath(still, slot), wallShadowPath(doors, `${slot}|doors`)]) {
    if (!shadow) continue;
    ctx.save();
    ctx.filter = 'blur(1.5px)';
    drawShadowPath(ctx, shadow.path, getSun().alpha, false, shadow.key);
    ctx.restore();
  }
}

/** @param {WallShadowPiece[]} pieces @param {string} slot @returns {{ path: Path2D, key: number } | null} */
function wallShadowPath(pieces, slot) {
  if (!pieces.length) return null;
  const sun = getSun();
  // (#425) the pieces as a number, not a line of text a frame (a phone spent more on that than on the walls)
  let key = 17;
  for (const piece of pieces) {
    key = Math.imul(key, 31) + piece.x * 7 + piece.y * 13 + piece.mask * 101 + (piece.open || 0) * 997 + WALL_KINDS.indexOf(piece.type) * 7919 | 0;
    if (piece.swing) key = Math.imul(key, 31) + piece.swing.x * 3 + piece.swing.y * 5 | 0;
  }
  let kept = wallShadowShapes.get(slot);
  if (!kept || key !== kept.key || pieces.length !== kept.count) {
    const shapes = pieces.map(piece => ({ x: piece.x, y: piece.y, tall: piece.type === 'wall_wood' || piece.type === 'wall_stone', parts: wallShadowShape(piece) }));
    kept = { key, count: pieces.length, shapes, dx: NaN, dy: NaN, shadow: null };
    wallShadowShapes.set(slot, kept);
  }
  // (and cast as before while the sun hasn't moved a tenth of a pixel)
  if (!kept.shadow || Math.abs(kept.dx - sun.dx) * 10 > 0.1 || Math.abs(kept.dy - sun.dy) * 10 > 0.1) {
    const shadow = new Path2D();
    for (const { x, y, tall, parts } of kept.shapes) {
      const height = (tall ? 10 : 8) * 0.35, ox = x + sun.dx * height, oy = y + sun.dy * height;
      for (const { m, rects } of parts) for (const r of rects) addRect(shadow, ox, oy, m, r);
    }
    Object.assign(kept, { shadow, dx: sun.dx, dy: sun.dy });
  }
  return { path: /** @type {Path2D} */ (kept.shadow), key: kept.key };
}

// A palisade: logs side by side, their sharpened tops, bands of rope across
export function drawWoodWall(x, y, mask = 0, doorMask = 0) {
  for (const [bit, dx, dy] of ARMS) {
    if (!(mask & bit)) continue;
    if (dy) { // north-south: log tops stacked
      for (let k = 0; k < 3; k++) {
        if (k === 2 && doorMask & bit) continue;
        const cy = y + dy * (9 + k * 6);
        ctx.fillStyle = '#5c3a17'; ctx.beginPath(); ctx.ellipse(x, cy, 7, 3.6, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = k % 2 ? '#8e5a2b' : '#9b6633'; ctx.beginPath(); ctx.ellipse(x, cy - 1, 6, 3, 0, 0, Math.PI * 2); ctx.fill();
      }
    } else { // east-west: logs side by side
      for (let k = 0; k < 3; k++) {
        if (k === 2 && doorMask & bit) continue;
        const lx = x + dx * (8 + k * 5.5) - 2.75;
        rect(lx, y - 12, 5.5, 25, k % 2 ? '#8e5a2b' : '#9b6633', '#5c3a17');
        poly([[lx, y - 12], [lx + 2.75, y - 15], [lx + 5.5, y - 12]], '#b07a42');
      }
      line(x, y - 4, x + dx * 15, y - 4, '#4e3016', 2);
      line(x, y + 7, x + dx * 15, y + 7, '#4e3016', 2);
    }
  }
  // the post in the middle: two or three logs with their points
  rect(x - 7, y - 11, 14, 24, '#7a4a20', '#4e3016');
  rect(x - 6, y - 10, 5.5, 22, '#9b6633'); rect(x + 0.5, y - 10, 5.5, 22, '#8e5a2b');
  poly([[x - 7, y - 11], [x - 3.5, y - 16], [x, y - 11]], '#b07a42');
  poly([[x, y - 11], [x + 3.5, y - 16], [x + 7, y - 11]], '#b07a42');
}

// Stonework uses the same post-and-arm silhouette as the palisade, with coursed masonry instead of logs.
export function drawStoneWall(x, y, mask = 0, desertVariant = null) {
  const palette = desertVariant === 0
    ? { dark: '#715438', base: '#927145', mid: '#b98f5a', light: '#d2b47b', seam: '#8d6c42' }
    : desertVariant === 1
      ? { dark: '#70452f', base: '#905a39', mid: '#b98150', light: '#d2a06a', seam: '#8a5939' }
      : { dark: '#35434b', base: '#52616a', mid: '#71818a', light: '#87969a', seam: '#4b5961' };
  const stone = (x0, y0, w, h, shade = 0) => {
    const fill = shade ? palette.light : palette.mid;
    rect(x0, y0, w, h, fill, palette.dark);
    line(x0 + 1, y0 + 1, x0 + w - 1, y0 + 1, 'rgba(255, 255, 255, 0.32)');
    if (h > w) {
      line(x0 + 1, y0 + h / 2, x0 + w - 1, y0 + h / 2, palette.seam, 1);
    } else {
      line(x0 + w / 2, y0 + 1, x0 + w / 2, y0 + h - 1, palette.seam, 1);
    }
  };
  for (const [bit, dx, dy] of ARMS) {
    if (!(mask & bit)) continue;
    if (dy) {
      for (let k = 0; k < 3; k++) stone(x - 7, y + dy * (9 + k * 6) - 3.5, 14, 7, k);
    } else {
      for (let k = 0; k < 3; k++) {
        stone(x + dx * (8 + k * 5.5) - 2.75, y - 12, 5.5, 25, k);
      }
    }
  }
  rect(x - 7, y - 11, 14, 24, palette.base, palette.dark);
  rect(x - 6, y - 10, 12, 22, palette.mid);
  line(x - 6, y - 9, x + 6, y - 9, 'rgba(255, 255, 255, 0.32)');
  line(x - 6, y - 3, x + 6, y - 3, palette.seam);
  line(x, y - 2, x, y + 4, palette.seam);
  line(x - 6, y + 5, x + 6, y + 5, palette.seam);
  line(x + 1, y + 6, x + 1, y + 11, palette.seam);
}

export function drawBackroomsWall(x, y, mask = 0, target = ctx) {
  const top = !!(mask & LINK.n), right = !!(mask & LINK.e);
  const bottom = !!(mask & LINK.s), left = !!(mask & LINK.w);
  target.save();
  target.fillStyle = '#b7a45e';
  target.fillRect(x - 15.5, y - 15.5, 31, 31);
  target.fillStyle = 'rgba(216, 199, 121, 0.55)';
  if (!top) target.fillRect(x - 15, y - 14, 30, 3);
  if (!left) target.fillRect(x - 14, y - 11, 3, 19);
  target.fillStyle = 'rgba(101, 81, 37, 0.55)';
  if (!bottom) target.fillRect(x - 15, y + 11, 30, 4);
  if (!right) target.fillRect(x + 11, y - 11, 3, 22);
  target.strokeStyle = '#66532f';
  target.lineWidth = 1.5;
  target.lineCap = 'square';
  target.beginPath();
  if (!top) { target.moveTo(x - 15, y - 15); target.lineTo(x + 15, y - 15); }
  if (!right) { target.moveTo(x + 15, y - 15); target.lineTo(x + 15, y + 15); }
  if (!bottom) { target.moveTo(x + 15, y + 15); target.lineTo(x - 15, y + 15); }
  if (!left) { target.moveTo(x - 15, y + 15); target.lineTo(x - 15, y - 15); }
  target.stroke();
  target.restore();
}

// A door in its frame, in a run of wall: two posts, the leaf hung on one and swung open (open 0..1) away from
// the hall (swing: where it opens towards). Planks (iron bands and rivets on an iron one)
export function drawDoorArt(x, y, iron, mask = 0, open = 0, swing = { x: 0, y: 1 }) {
  const vertical = (mask & (LINK.n | LINK.s)) && !(mask & (LINK.e | LINK.w));
  // the wall each side, in the local frame (along x); a door with no wall by it stands in a bare frame
  const post = '#7a4a20', ironPost = '#4d5656';
  ctx.save(); ctx.translate(x, y); if (vertical) ctx.rotate(Math.PI / 2);
  const along = vertical ? [mask & LINK.s, mask & LINK.n] : [mask & LINK.w, mask & LINK.e]; // local -x, +x
  [-1, 1].forEach((d, i) => {
    if (!along[i]) return;
    if (iron) rect(d < 0 ? -15 : 11, -7, 4, 14, '#5d6d7e', '#2c3e50');
    else for (let k = 0; k < 2; k++) rect(d * (11 + k * 2.2) - (d < 0 ? 2.2 : 0), -11, 2.2, 22, k ? '#8e5a2b' : '#9b6633', '#5c3a17');
  });
  rect(-15, -10, 5, 20, iron ? ironPost : post, '#2e1d0c'); rect(10, -10, 5, 20, iron ? ironPost : post, '#2e1d0c');
  // the ground in the doorway
  rect(-10, -7, 20, 14, 'rgba(60, 40, 20, 0.35)');
  // The gate pivots at the left post; its local +y direction decides which side it opens toward.
  const yAxis = vertical ? { x: -1, y: 0 } : { x: 0, y: 1 };
  const sign = swing.x * yAxis.x + swing.y * yAxis.y >= 0 ? 1 : -1;
  ctx.translate(-10, 0); ctx.rotate(sign * open * Math.PI * 0.46);
  const leaf = open < 0.98 ? 20 - open * 6 : 14;
  if (iron) {
    rect(0, -7, leaf, 14, '#4d5656', '#263238');
    for (const px of [3, 8, 13, 18]) if (px < leaf) rect(px - 1, -6, 2, 12, '#9aa5a7', '#37474f', 0.6);
    rect(0, -5, leaf, 2, '#7f8c8d');
    rect(0, 3, leaf, 2, '#7f8c8d');
  } else {
    rect(0, -7, leaf, 14, '#6d4520', '#4e3016');
    for (const px of [2, 7, 12, 17]) if (px < leaf) {
      rect(px, -6, 3, 12, '#9b6633', '#5c3a17', 0.8);
    }
    rect(0, -5, leaf, 2, '#8e5a2b', '#5c3a17', 0.7);
    rect(0, 3, leaf, 2, '#8e5a2b', '#5c3a17', 0.7);
  }
  ctx.fillStyle = '#f39c12'; ctx.fillRect(Math.min(leaf - 2, 16), -1, 2, 2);
  ctx.restore();
}

// ---- Homes and workplaces

// A canvas tent: two sloped sides, the ridge pole, the flap open at the front, pegs and ropes
export function drawTentArt(x, y) {
  shadow(x, y + 2, 26, 22, 6);
  poly([[x - 13, y + 12], [x, y - 13], [x, y + 12]], '#e67e22', '#8e3e05');
  poly([[x, y - 13], [x + 13, y + 12], [x, y + 12]], '#ca6f1e', '#8e3e05');
  poly([[x - 4, y + 12], [x, y + 1], [x + 4, y + 12]], '#4a2511');
  line(x, y - 14, x, y + 12, '#5d4037', 1.5);
  for (const [px, py, qx, qy] of [[-13, 12, -16, 15], [13, 12, 16, 15]]) { line(x + px, y + py, x + qx, y + qy, '#d7bfa0'); ctx.fillStyle = '#5d4037'; ctx.fillRect(x + qx - 1, y + qy - 1, 2, 2); }
}

// The workshop: a timber shed open to the front, a bench with a saw and a log by it
export function drawWorkshopArt(x, y) {
  house(x, y - 3, 26, 20, { roof: '#a0522d', roofDark: '#8b4513', wall: '#c8a46a', wallDark: '#7a5230', door: '#5d4037' });
  rect(x - 12, y + 9, 13, 4, '#8e5a2b', '#5c3a17');
  line(x - 9, y + 9, x - 2, y + 6, '#bdc3c7', 2);
  ctx.fillStyle = '#9b6633'; ctx.beginPath(); ctx.ellipse(x + 8, y + 11, 5, 2.5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#d4a373'; ctx.beginPath(); ctx.ellipse(x + 12, y + 11, 1.5, 2.5, 0, 0, Math.PI * 2); ctx.fill();
}

// The smithy: dark stone, a slate roof, its chimney glowing, the anvil out in front
export function drawSmithyArt(x, y) {
  house(x, y - 3, 26, 20, { roof: '#4d5656', roofDark: '#2c3e50', wall: '#7f8c8d', wallDark: '#34495e', door: '#1b2631' });
  rect(x + 5, y - 15, 5, 6, '#5d6d7e', '#2c3e50');
  ctx.fillStyle = '#e67e22'; ctx.fillRect(x + 6, y - 15, 3, 2);
  // the anvil
  poly([[x - 12, y + 9], [x - 2, y + 9], [x - 4, y + 11], [x - 10, y + 11]], '#2c3e50');
  rect(x - 9, y + 11, 4, 3, '#2c3e50');
  line(x - 12, y + 9, x - 2, y + 9, '#95a5a6');
}

// (#326) The smelter, as the others are seen (from above, a little from the front): a squat furnace of stone
// courses, its domed top, a glowing mouth in its front, a chimney at the back with a wisp of smoke
export function drawSmelterArt(x, y) {
  shadow(x, y, 26, 24, 8);
  // the body: its front face of stone courses
  rect(x - 12, y - 2, 24, 14, '#7f8c8d', '#2c3e50');
  for (let row = 0; row < 3; row++) {
    const by = y - 2 + row * 4.6, shift = row % 2 ? 3 : 0;
    line(x - 12, by, x + 12, by, 'rgba(0, 0, 0, 0.3)');
    for (let bx = x - 12 + shift; bx < x + 12; bx += 6) line(bx, by, bx, by + 4.6, 'rgba(0, 0, 0, 0.25)');
  }
  // the dome over it, lit a little on its top
  ctx.fillStyle = '#95a5a6'; ctx.strokeStyle = '#2c3e50'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.ellipse(x, y - 2, 12, 9, 0, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.18)'; ctx.beginPath(); ctx.ellipse(x - 3, y - 7, 6, 3, -0.2, 0, Math.PI * 2); ctx.fill();
  // the chimney at the back, smoke
  rect(x + 3, y - 15, 5, 7, '#5d6d7e', '#2c3e50');
  const now = animationTimeMs(), t = now / 900 + x;
  ctx.fillStyle = 'rgba(200, 200, 200, 0.35)';
  for (let k = 0; k < 3; k++) { const p = (t + k / 3) % 1; ctx.beginPath(); ctx.arc(x + 5.5 + Math.sin((t + k) * 2) * 2, y - 16 - p * 10, 1.5 + p * 2.5, 0, Math.PI * 2); ctx.fill(); }
  // its mouth, glowing
  const glow = 0.75 + Math.sin(now / 300 + x) * 0.15;
  ctx.fillStyle = '#2c1a0e'; ctx.beginPath(); ctx.roundRect(x - 5, y + 3, 10, 8, [4, 4, 0, 0]); ctx.fill();
  ctx.fillStyle = `rgba(230, 126, 34, ${glow})`; ctx.beginPath(); ctx.roundRect(x - 4, y + 5, 8, 6, [3, 3, 0, 0]); ctx.fill();
  ctx.fillStyle = '#f9e79f'; ctx.fillRect(x - 2, y + 8, 4, 3);
}

// (#326) A campfire, as the others are seen: a ring of stones round the ashes (the near ones bigger), logs laid
// across, its flames rising while it burns
export function drawCampfireArt(x, y, burning) {
  const now = animationTimeMs();
  shadow(x, y + 3, 26, 16, 8);
  ctx.fillStyle = '#3b3530'; ctx.beginPath(); ctx.ellipse(x, y + 3, 10, 6, 0, 0, Math.PI * 2); ctx.fill(); // the ashes
  // the far stones, then the logs, then the near stones over them
  const stone = (a, big) => {
    const sx = x + Math.cos(a) * 12, sy = y + 3 + Math.sin(a) * 7.5, r = big ? 3.2 : 2.5;
    ctx.fillStyle = big ? '#95a5a6' : '#7f8c8d'; ctx.strokeStyle = '#4d5656'; ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.ellipse(sx, sy, r * 1.15, r, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  };
  for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2; if (Math.sin(a) < 0) stone(a, false); }
  for (const [ax, ay, bx, by] of [[-8, 6, 8, 0], [-8, 0, 8, 6], [-1, -2, 1, 8]]) {
    ctx.strokeStyle = '#6d4520'; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x + ax, y + ay); ctx.lineTo(x + bx, y + by); ctx.stroke();
    ctx.strokeStyle = '#8e5a2b'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(x + ax, y + ay - 0.8); ctx.lineTo(x + bx, y + by - 0.8); ctx.stroke();
  }
  ctx.lineCap = 'butt';
  if (burning) {
    const k = 1 + Math.sin(now / 110 + x) * 0.12;
    ctx.fillStyle = '#e67e22'; ctx.beginPath(); ctx.moveTo(x - 7, y + 4); ctx.quadraticCurveTo(x - 4, y - 8 * k, x, y - 15 * k); ctx.quadraticCurveTo(x + 4, y - 8 * k, x + 7, y + 4); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f1c40f'; ctx.beginPath(); ctx.moveTo(x - 3.5, y + 4); ctx.quadraticCurveTo(x, y - 9 * k, x + 3.5, y + 4); ctx.closePath(); ctx.fill();
  } else {
    ctx.fillStyle = 'rgba(230, 126, 34, 0.35)'; ctx.beginPath(); ctx.ellipse(x, y + 3, 4, 2.4, 0, 0, Math.PI * 2); ctx.fill(); // (embers)
  }
  for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2; if (Math.sin(a) >= 0) stone(a, true); }
}

// (#326) Spikes: sharpened stakes in rows on a plank base, each pointing up, lit on one side; a broken one's bent
// over and grey
export function drawSpikesArt(x, y, broken) {
  shadow(x, y, 26, 22, 3);
  rect(x - 13, y - 9, 26, 22, '#6d4c2f', '#3e2716');
  for (let k = -8; k <= 8; k += 5.5) line(x - 13, y + k + 2, x + 13, y + k + 2, 'rgba(0, 0, 0, 0.2)');
  for (const [px, py] of [[-8, -4], [0, -4], [8, -4], [-4, 4], [4, 4], [-8, 11], [0, 11], [8, 11]].sort((a, b) => a[1] - b[1])) {
    const bx = x + px, by = y + py, tip = broken ? [bx + 5, by - 3] : [bx, by - 11];
    poly([[bx - 2.6, by], tip, [bx + 2.6, by]], broken ? '#5f6a6a' : '#b0bec5', 'rgba(0, 0, 0, 0.5)', 0.7);
    if (!broken) poly([[bx, by], tip, [bx + 2.6, by]], '#78909c');
    ctx.fillStyle = '#4e3016'; ctx.fillRect(bx - 2.6, by - 1, 5.2, 2);
  }
}

// (#326) A training dummy, one of its looks (variant): a straw man on a post with a sack head; with a pot for a
// helmet; with a painted target on its chest; a wooden pell with arms; one with a battered shield
/** @type {[string, number][]} */
export const DUMMY_VARIANTS = [['sack', 40], ['pot', 20], ['target', 20], ['pell', 12], ['shield', 8]];
export function pickDummyVariant() {
  let n = Math.random() * DUMMY_VARIANTS.reduce((sum, v) => sum + v[1], 0);
  return DUMMY_VARIANTS.find(v => (n -= v[1]) < 0)?.[0] || DUMMY_VARIANTS[0][0];
}

export function drawDummyArt(x, y, variant) {
  shadow(x, y + 6, 14, 10, 5);
  rect(x - 1.5, y - 4, 3, 17, '#6d4520', '#3e2716'); // the post
  rect(x - 5, y + 11, 10, 3, '#4e3016');
  if (variant === 'pell') {
    rect(x - 4, y - 12, 8, 16, '#a47148', '#5c3a17'); // a stout log
    line(x - 4, y - 6, x - 10, y - 9, '#8e5a2b', 2.5); line(x + 4, y - 6, x + 10, y - 3, '#8e5a2b', 2.5);
    ctx.fillStyle = '#5c3a17'; ctx.beginPath(); ctx.arc(x, y - 6, 1.2, 0, Math.PI * 2); ctx.fill();
    return;
  }
  line(x - 9, y - 4, x + 9, y - 4, '#6d4520', 2.5); // the cross bar, its arms
  ctx.fillStyle = '#d4b06a'; ctx.strokeStyle = '#8a6d32'; ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.ellipse(x, y - 2, 5.5, 7, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); // the straw body
  for (const sx of [-2, 0, 2]) line(x + sx, y - 7, x + sx * 1.3, y + 4, 'rgba(138, 109, 50, 0.6)', 0.6);
  ctx.fillStyle = '#c8a46a'; ctx.beginPath(); ctx.arc(x, y - 12, 4, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); // the sack head
  line(x - 3, y - 9.5, x + 3, y - 9.5, '#8a6d32', 0.8);
  if (variant === 'pot') { ctx.fillStyle = '#7f8c8d'; ctx.beginPath(); ctx.ellipse(x, y - 14, 5, 3, 0, Math.PI, 0); ctx.fill(); rect(x - 5.5, y - 14.5, 11, 1.5, '#5d6d7e'); }
  if (variant === 'target') {
    for (const [r, c] of /** @type {[number, string][]} */ ([[3.5, '#c0392b'], [2.3, '#ecf0f1'], [1.1, '#c0392b']])) { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, y - 2, r, 0, Math.PI * 2); ctx.fill(); }
  } else { ctx.fillStyle = '#3e2723'; ctx.fillRect(x - 2, y - 13, 1.2, 1.2); ctx.fillRect(x + 1, y - 13, 1.2, 1.2); }
  if (variant === 'shield') { ctx.fillStyle = '#8e5a2b'; ctx.strokeStyle = '#4e3016'; ctx.beginPath(); ctx.arc(x + 7, y - 2, 4.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); line(x + 4, y - 4, x + 9.5, y + 0.5, '#4e3016', 0.8); }
}

// (#326) A torch post: a stake with its head, its shadow; burning when lit
export function drawTorchPostArt(x, y, lit) {
  shadow(x, y + 8, 8, 6, 3);
  rect(x - 2, y - 6, 4, 18, '#6d4520', '#3e2716');
  rect(x - 4, y - 9, 8, 4, '#3e2723');
  if (lit) {
    const k = 1 + Math.sin(animationTimeMs() / 90 + x) * 0.15;
    ctx.fillStyle = '#e67e22'; ctx.beginPath(); ctx.ellipse(x, y - 13, 4 * k, 6 * k, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f9e79f'; ctx.beginPath(); ctx.ellipse(x, y - 12, 2 * k, 3 * k, 0, 0, Math.PI * 2); ctx.fill();
  }
}

// The warehouse (#279): an open storehouse, all one bay: a plank floor, a back wall, four posts and a roof over
// its back half; what it holds stands on the floor under it (drawStoreContents)
export function drawWarehouseArt(x, y) {
  shadow(x, y, 28, 26);
  rect(x - 13, y - 12, 26, 25, '#8a6a45', '#5c3a17'); // the floor
  for (let k = -8; k <= 8; k += 4) line(x - 13, y + k, x + 13, y + k, 'rgba(0, 0, 0, 0.18)', 1);
  rect(x - 13, y - 13, 26, 4, '#6d4520', '#3e2716'); // the back wall
  for (const [px, py] of [[-12, -12], [11, -12], [-12, 10], [11, 10]]) rect(x + px, y + py, 2.5, 3, '#4e3016');
  // the roof over the back half, its eaves a little out
  poly([[x - 15, y - 15], [x + 15, y - 15], [x + 15, y - 2], [x - 15, y - 2]], '#7b241c', '#4a1410');
  line(x - 15, y - 8.5, x + 15, y - 8.5, 'rgba(0, 0, 0, 0.3)', 1);
  for (let k = -10; k <= 10; k += 5) line(x + k, y - 15, x + k, y - 2, 'rgba(0, 0, 0, 0.12)', 1);
}

// The lookout: four posts and braces under a plank platform with a railing, a little roof over a corner
export function drawWatchtowerArt(x, y) {
  shadow(x, y, 24, 24);
  ctx.fillStyle = '#5d3a1a';
  for (const [px, py] of [[-13, -13], [9, -13], [-13, 9], [9, 9]]) ctx.fillRect(x + px, y + py, 4, 4);
  line(x - 11, y - 11, x + 11, y + 11, '#6d4520', 2); line(x + 11, y - 11, x - 11, y + 11, '#6d4520', 2);
  rect(x - 11, y - 11, 22, 22, '#a47148');
  for (let i = -6; i <= 6; i += 4) line(x - 11, y + i, x + 11, y + i, 'rgba(92, 58, 23, 0.55)');
  ctx.strokeStyle = '#4e2f14'; ctx.lineWidth = 2; ctx.strokeRect(x - 11, y - 11, 22, 22);
  for (const [px, py] of [[-11, -11], [11, -11], [-11, 11], [11, 11]]) { ctx.fillStyle = '#3e2723'; ctx.beginPath(); ctx.arc(x + px, y + py, 2, 0, Math.PI * 2); ctx.fill(); }
}

// The persistent enemy camp's outpost: a faction-specific landmark distinct from a warehouse or platform.
export function drawEnemyCampOutpostArt(x, y, faction) {
  shadow(x, y + 3, 38, 34, 7);
  if (faction === 'undead') {
    poly([[x - 18, y - 10], [x - 12, y - 17], [x + 12, y - 17], [x + 18, y - 10], [x + 15, y + 12], [x - 15, y + 12]], '#55575c', '#24242a', 2);
    poly([[x - 16, y - 11], [x - 10, y - 20], [x + 11, y - 20], [x + 16, y - 11]], '#85878b', '#303138', 1.5);
    rect(x - 6, y - 2, 12, 14, '#27252b', '#17151a');
    poly([[x - 7, y - 2], [x, y - 9], [x + 7, y - 2]], '#77797e', '#303138');
    rect(x - 2, y + 3, 4, 9, '#111014');
    line(x, y - 24, x, y - 16, '#c9c4d2', 2);
    line(x - 3, y - 21, x + 3, y - 21, '#c9c4d2', 2);
    for (const [dx, dy] of [[-12, 7], [12, 7]]) {
      ctx.fillStyle = '#a678c2'; ctx.beginPath(); ctx.arc(x + dx, y + dy, 2, 0, Math.PI * 2); ctx.fill();
    }
    return;
  }
  if (faction === 'demons') {
    poly([[x - 19, y + 9], [x - 16, y - 5], [x - 9, y - 14], [x + 9, y - 14], [x + 16, y - 5], [x + 19, y + 9], [x + 11, y + 15], [x - 11, y + 15]], '#30201f', '#120b0b', 2);
    poly([[x - 13, y + 5], [x - 10, y - 4], [x - 5, y - 9], [x + 5, y - 9], [x + 10, y - 4], [x + 13, y + 5]], '#171011', '#5d2724', 1.5);
    poly([[x - 10, y - 12], [x - 14, y - 23], [x - 4, y - 15]], '#5a2523', '#160d0d');
    poly([[x + 10, y - 12], [x + 14, y - 23], [x + 4, y - 15]], '#5a2523', '#160d0d');
    ctx.fillStyle = '#e74c3c'; ctx.beginPath(); ctx.ellipse(x, y + 3, 5, 8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f39c12'; ctx.beginPath(); ctx.ellipse(x, y + 5, 2.5, 5, 0, 0, Math.PI * 2); ctx.fill();
    return;
  }
  rect(x - 17, y - 13, 34, 27, '#795332', '#3e2918', 2);
  for (const px of [-14, 12]) {
    rect(x + px, y - 17, 4, 33, '#50351f', '#2b1d12');
    rect(x + px + 0.8, y - 16, 1.2, 29, '#a47643');
  }
  rect(x - 14, y - 16, 28, 4, '#a47643', '#3e2918');
  rect(x - 14, y + 9, 28, 4, '#6d4520', '#3e2918');
  rect(x - 4, y + 1, 8, 12, '#3e2723', '#241713');
}

// The demons' den: a mound of dark stone, horned at the top, its mouth glowing
export function drawDenArt(x, y) {
  shadow(x, y + 2, 26, 20, 10);
  poly([[x - 14, y + 13], [x - 11, y - 2], [x - 4, y - 10], [x + 4, y - 10], [x + 11, y - 2], [x + 14, y + 13]], '#4a2c2a', '#1b0f0e', 1.5);
  poly([[x - 7, y - 7], [x - 10, y - 15], [x - 3, y - 9]], '#2c1a19');
  poly([[x + 7, y - 7], [x + 10, y - 15], [x + 3, y - 9]], '#2c1a19');
  poly([[x - 5, y + 13], [x - 4, y + 3], [x, y], [x + 4, y + 3], [x + 5, y + 13]], '#e8572a');
  poly([[x - 2, y + 13], [x, y + 6], [x + 2, y + 13]], '#f9e79f');
}

// ---- The town hall

// The humans': a timber hall on a stone footing, a tiled roof, its chimney, a door and windows
function drawHumanHall(x, y) {
  const w = 58, h = 50;
  shadow(x, y, w, h, 6);
  rect(x - w / 2 - 1, y + h / 2 - 5, w + 2, 6, '#7f8c8d', '#34495e');
  house(x, y - 2, w, h - 4, { roof: '#a04000', roofDark: '#873600', wall: '#c8a46a', wallDark: '#7a5230', door: '#4e3016' });
  for (const wx of [-18, 12]) { rect(x + wx, y + 9, 7, 6, '#f7dc6f', '#5c3a17'); line(x + wx + 3.5, y + 9, x + wx + 3.5, y + 15, '#5c3a17'); }
  rect(x + 12, y - h / 2 - 2, 6, 10, '#7f8c8d', '#34495e');
}

// The undead's: a square of dark earth inside an iron fence, rows of headstones, a stone crypt at the back
function drawGraveyard(x, y) {
  const s = 58;
  shadow(x, y, s, s, 2);
  rect(x - s / 2, y - s / 2, s, s, '#2e2b2f');
  ctx.strokeStyle = '#1b1b1f'; ctx.lineWidth = 2; ctx.strokeRect(x - s / 2 + 1, y - s / 2 + 1, s - 2, s - 2);
  for (let k = 0; k <= 12; k++) for (const [ax, ay] of [[x - s / 2 + (k * s) / 12, y - s / 2], [x - s / 2 + (k * s) / 12, y + s / 2], [x - s / 2, y - s / 2 + (k * s) / 12], [x + s / 2, y - s / 2 + (k * s) / 12]]) { ctx.fillStyle = '#95a5a6'; ctx.fillRect(ax - 1, ay - 1, 2, 2); }
  // the crypt
  rect(x - 12, y - 25, 24, 16, '#7f8c8d', '#2c3e50');
  poly([[x - 14, y - 25], [x, y - 29], [x + 14, y - 25]], '#5d6d7e', '#2c3e50');
  rect(x - 4, y - 19, 8, 10, '#1b1b1f');
  line(x, y - 33, x, y - 27, '#bdc3c7', 2); line(x - 2.5, y - 31, x + 2.5, y - 31, '#bdc3c7', 2);
  // headstones in rows
  for (const [gx, gy] of [[-19, 0], [-8, 0], [8, 0], [19, 0], [-19, 14], [-8, 14], [8, 14], [19, 14]]) {
    ctx.fillStyle = '#4a3b2f'; ctx.fillRect(x + gx - 4, y + gy + 3, 8, 4);
    ctx.fillStyle = '#aab7b8'; ctx.beginPath(); ctx.roundRect(x + gx - 3, y + gy - 5, 6, 9, [3, 3, 0, 0]); ctx.fill();
    ctx.strokeStyle = '#5d6d7e'; ctx.lineWidth = 0.8; ctx.stroke();
  }
}

// The demons': a ring of obsidian rocks round a gate of two horned pillars, fire inside it
function drawHellgate(x, y) {
  shadow(x, y, 56, 50, 16);
  poly([[x - 28, y + 6], [x - 24, y - 14], [x - 12, y - 24], [x + 10, y - 25], [x + 25, y - 13], [x + 28, y + 8], [x + 18, y + 22], [x - 16, y + 23]], '#2d1b1b', '#120909', 2);
  for (const [px, py] of [[-20, 10], [-14, -14], [16, -16], [21, 10], [2, 18]]) { ctx.fillStyle = '#3d2424'; ctx.beginPath(); ctx.arc(x + px, y + py, 4, 0, Math.PI * 2); ctx.fill(); }
  // the pillars and their horns
  for (const side of [-1, 1]) {
    rect(x + side * 13 - 4, y - 14, 8, 26, '#1b1010', '#000');
    poly([[x + side * 13 - 4, y - 14], [x + side * 19, y - 26], [x + side * 13 + 4, y - 14]], '#5b2c2c');
  }
  // the arch and the fire in it
  ctx.fillStyle = '#120909'; ctx.beginPath(); ctx.moveTo(x - 9, y + 12); ctx.lineTo(x - 9, y - 6); ctx.arc(x, y - 6, 9, Math.PI, 0); ctx.lineTo(x + 9, y + 12); ctx.closePath(); ctx.fill();
  const k = 1 + Math.sin(animationTimeMs() / 140) * 0.08;
  ctx.fillStyle = '#e74c3c'; ctx.beginPath(); ctx.ellipse(x, y + 4, 7 * k, 10 * k, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f39c12'; ctx.beginPath(); ctx.ellipse(x, y + 6, 4.5 * k, 7 * k, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f9e79f'; ctx.beginPath(); ctx.ellipse(x, y + 8, 2 * k, 3.5 * k, 0, 0, Math.PI * 2); ctx.fill();
}

export function drawHallArt(x, y) {
  const hall = getTownHallFaction().hall;
  if (hall === 'hellgate') drawHellgate(x, y);
  else if (hall === 'graveyard') drawGraveyard(x, y);
  else drawHumanHall(x, y);
}
