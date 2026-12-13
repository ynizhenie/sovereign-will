// Drawn icons: every icon in the game is painted here, in the flat style of the map tiles, instead
// of an emoji (emoji look different on every phone, and some don't have them at all).
//
// - ICONS: name -> painter (c) drawing on a 32×32 grid. Config items name theirs in `icon`.
// - Texts mark an icon with [[name]] (i18n.js, formatCost...). richText() turns those into HTML
//   (<i class="ic ic-name">, the pictures come from a stylesheet made at start-up), fillRichText() draws
//   them on the canvas, and plainText() drops them where only text fits (tooltips).
// - drawIcon(ctx, name, x, y, size) draws one centred at (x, y) on the canvas.

import { GAME_CONFIG } from '../content/configs/index.js';

export const ICON_PIXELS = 64; // each icon is painted once at this size and scaled from there

// ---- Painting helpers (c: a context scaled to the 32×32 grid)

export function icPath(c, points, close = true) {
  c.beginPath();
  c.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) c.lineTo(points[i][0], points[i][1]);
  if (close) c.closePath();
}
export function icFill(c, color, points) { c.fillStyle = color; icPath(c, points); c.fill(); }
export function icLine(c, color, width, points) {
  c.strokeStyle = color; c.lineWidth = width; c.lineCap = 'round'; c.lineJoin = 'round';
  icPath(c, points, false); c.stroke();
}
export function icCircle(c, color, x, y, r) { c.fillStyle = color; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); }
export function icRing(c, color, width, x, y, r, from = 0, to = Math.PI * 2) {
  c.strokeStyle = color; c.lineWidth = width; c.lineCap = 'round'; c.beginPath(); c.arc(x, y, r, from, to); c.stroke();
}
export function icRect(c, color, x, y, w, h) { c.fillStyle = color; c.fillRect(x, y, w, h); }
export function icRound(c, color, x, y, w, h, r) {
  c.fillStyle = color; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill();
}
export function icEllipse(c, color, x, y, rx, ry, rot = 0) {
  c.fillStyle = color; c.beginPath(); c.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); c.fill();
}

// shared shapes
export const icSword = (c, blade, edge) => {
  icFill(c, blade, [[22, 4], [27, 5], [12, 20], [10, 18]]);
  icLine(c, edge, 1.2, [[25, 5], [11, 19]]);
  icLine(c, '#f39c12', 3, [[7, 15], [15, 23]]);
  icLine(c, '#8e5a2b', 3, [[10, 20], [5, 25]]);
  icCircle(c, '#f39c12', 4.5, 25.5, 2);
};
export const icKatana = c => {
  icLine(c, '#211b1b', 4, [[5, 27], [11, 21]]);
  icLine(c, '#b8a47a', 0.8, [[6.5, 25.5], [8, 26.5]]);
  icLine(c, '#b8a47a', 0.8, [[8, 24], [9.5, 25]]);
  icLine(c, '#b8a47a', 0.8, [[9.5, 22.5], [11, 23.5]]);
  c.fillStyle = '#b08b45'; c.beginPath(); c.ellipse(13, 19, 2.4, 1.5, -Math.PI / 4, 0, Math.PI * 2); c.fill();
  c.beginPath();
  c.moveTo(14.5, 17.5); c.quadraticCurveTo(21, 8, 27, 4);
  c.lineTo(29, 6); c.quadraticCurveTo(23, 16, 15.5, 20.5);
  c.closePath(); c.fillStyle = '#e5e8e8'; c.fill();
  c.strokeStyle = 'rgba(0, 0, 0, 0.4)'; c.lineWidth = 0.8; c.stroke();
  c.beginPath(); c.moveTo(16, 18); c.quadraticCurveTo(22, 9.5, 27.5, 5);
  c.strokeStyle = '#fff'; c.lineWidth = 1; c.lineCap = 'round'; c.stroke();
};
export const icSpear = (c, shaft) => {
  icLine(c, shaft, 2.6, [[5, 27], [22, 10]]);
  icFill(c, '#dfe6e9', [[28, 4], [25, 13], [19, 7]]);
};
export const icAxe = (c, head, edge) => {
  icLine(c, '#8e5a2b', 3, [[8, 28], [20, 6]]);
  icFill(c, head, [[16, 6], [26, 3], [28, 13], [19, 13]]);
  icLine(c, edge, 1.5, [[26, 4], [28, 12]]);
};
export const icPickaxe = (c, head) => {
  icLine(c, '#8e5a2b', 3, [[7, 28], [20, 9]]);
  c.strokeStyle = head; c.lineWidth = 3.5; c.lineCap = 'round';
  c.beginPath(); c.moveTo(6, 9); c.quadraticCurveTo(17, 1, 29, 12); c.stroke();
};
export const icRockLump = (c, x, y, s, color, shade) => {
  icFill(c, color, [[x - 7 * s, y + 5 * s], [x - 8 * s, y - 1 * s], [x - 3 * s, y - 6 * s], [x + 4 * s, y - 6 * s], [x + 8 * s, y], [x + 6 * s, y + 5 * s]]);
  icFill(c, shade, [[x - 7 * s, y + 5 * s], [x + 6 * s, y + 5 * s], [x + 8 * s, y], [x + 2 * s, y + 2 * s]]);
};
// (#306) a house seen from above at a slant, as building.art.js draws them: a two-toned roof, its front wall and door
export function icHouse(c, x, y, w, h, roof, roofDark, wall, wallDark, door) {
  const top = y - h / 2, wallH = Math.round(h * 0.32), roofH = h - wallH;
  icRect(c, wall, x - w / 2, top + roofH, w, wallH); c.strokeStyle = wallDark; c.lineWidth = 1; c.strokeRect(x - w / 2 + 0.5, top + roofH + 0.5, w - 1, wallH - 1);
  icRect(c, door, x - 3, top + roofH + 2, 6, wallH - 2);
  icRect(c, roofDark, x - w / 2 - 1, top + roofH / 2, w + 2, roofH / 2 + 1);
  icRect(c, roof, x - w / 2 - 1, top, w + 2, roofH / 2);
  icLine(c, 'rgba(0, 0, 0, 0.35)', 1.5, [[x - w / 2 - 1, top + roofH / 2], [x + w / 2 + 1, top + roofH / 2]]);
  c.strokeStyle = 'rgba(0, 0, 0, 0.45)'; c.lineWidth = 1; c.strokeRect(x - w / 2 - 0.5, top - 0.5, w + 1, roofH + 1.5);
}
export const icTile = (c, color, edge) => { icRound(c, color, 3, 3, 26, 26, 4); c.strokeStyle = edge; c.lineWidth = 2; c.beginPath(); c.roundRect(3, 3, 26, 26, 4); c.stroke(); };
export const icCrown = (c, color, shade) => {
  icRect(c, '#6d4c2f', 14, 18, 4, 11);
  icCircle(c, shade, 16, 14, 11);
  icCircle(c, color, 14.5, 12.5, 9);
};
export const icSprout = c => {
  icLine(c, '#27ae60', 2.5, [[16, 28], [16, 14]]);
  icEllipse(c, '#2ecc71', 10.5, 13, 6, 3.5, -0.5);
  icEllipse(c, '#58d68d', 21.5, 11, 6, 3.5, 0.5);
  icEllipse(c, '#6d4c2f', 16, 28, 8, 2.5);
};
export const icFish = (c, body, fin) => {
  icEllipse(c, body, 15, 16, 10, 6.5);
  icFill(c, fin, [[24, 16], [30, 9], [30, 23]]);
  icCircle(c, '#fff', 9.5, 14.5, 2); icCircle(c, '#2c3e50', 9.5, 14.5, 1);
};
export const icFlame = (c, x, y, s) => {
  c.fillStyle = '#e67e22'; c.beginPath(); c.moveTo(x - 8 * s, y);
  c.quadraticCurveTo(x - 9 * s, y - 10 * s, x, y - 18 * s); c.quadraticCurveTo(x + 9 * s, y - 10 * s, x + 8 * s, y); c.closePath(); c.fill();
  c.fillStyle = '#f1c40f'; c.beginPath(); c.moveTo(x - 4 * s, y);
  c.quadraticCurveTo(x - 4 * s, y - 6 * s, x, y - 10 * s); c.quadraticCurveTo(x + 4 * s, y - 6 * s, x + 4 * s, y); c.closePath(); c.fill();
};
export const icPerson = (c, body, scale) => {
  icCircle(c, '#1e272e', 16, 17, 12 * scale + 1.5);
  icCircle(c, body, 16, 17, 12 * scale);
};
function drawHumanUnit(c, body, scale) {
  const radius = 12 * scale;
  icCircle(c, '#1e272e', 16, 16, radius + 1.5);
  icCircle(c, '#f1c27d', 16, 16, radius);
  const eyeSize = Math.max(2.5, 3.2 * scale);
  icRect(c, '#1e272e', 16 - 4 * scale - eyeSize / 2, 16 - eyeSize / 2, eyeSize, eyeSize);
  icRect(c, '#1e272e', 16 + 4 * scale - eyeSize / 2, 16 - eyeSize / 2, eyeSize, eyeSize);
}
export const icZone = (c, fill, edge) => { icRound(c, fill, 4, 4, 24, 24, 3); c.strokeStyle = edge; c.lineWidth = 2.5; c.beginPath(); c.roundRect(4, 4, 24, 24, 3); c.stroke(); };
export const icArrow = (c, x) => {
  icLine(c, '#8e5a2b', 2, [[x, 27], [x, 9]]);
  icFill(c, '#bdc3c7', [[x - 3.5, 10], [x, 3], [x + 3.5, 10]]);
  icFill(c, '#ecf0f1', [[x, 22], [x - 3.5, 29], [x - 3.5, 24], [x, 18]]);
  icFill(c, '#d5dbdb', [[x, 22], [x + 3.5, 29], [x + 3.5, 24], [x, 18]]);
};

function icWoodFence(c) {
  icRect(c, '#4e3016', 3, 10, 26, 4);
  icRect(c, '#4e3016', 3, 21, 26, 4);
  for (const x of [6, 16, 26]) {
    icRect(c, '#6d4520', x - 3, 8, 6, 19);
    icRect(c, '#9b6633', x - 2, 9, 4, 17);
    icFill(c, '#b07a42', [[x - 3, 9], [x, 4], [x + 3, 9]]);
    icLine(c, '#5c3a17', 0.8, [[x - 2, 12], [x - 2, 24]]);
  }
}

function icWoodGate(c) {
  icRect(c, '#6d4520', 3, 7, 5, 20);
  icRect(c, '#9b6633', 4, 8, 3, 18);
  icRect(c, '#6d4520', 25, 7, 5, 20);
  icRect(c, '#9b6633', 26, 8, 3, 18);
  c.save();
  c.translate(7, 16);
  c.rotate(-Math.PI / 5);
  icRect(c, '#4e3016', 0, -6.5, 19, 13);
  icRect(c, '#6d4520', 0, -5.5, 18, 11);
  for (const x of [2, 7, 12]) {
    icRect(c, '#9b6633', x, -4.5, 3, 9);
  }
  icRect(c, '#8e5a2b', 0, -4.5, 17, 1.5);
  icRect(c, '#8e5a2b', 0, 3, 17, 1.5);
  c.restore();
  icRect(c, '#f39c12', 6, 15, 2, 2);
}

export const ICONS = {
  // ---- Messages and controls
  no: c => { icLine(c, '#e74c3c', 5.5, [[8, 8], [24, 24]]); icLine(c, '#e74c3c', 5.5, [[24, 8], [8, 24]]); },
  close: c => { icLine(c, '#bdc3c7', 4.5, [[9, 9], [23, 23]]); icLine(c, '#bdc3c7', 4.5, [[23, 9], [9, 23]]); },
  settings: c => {
    for (const [y, x] of [[7, 11], [16, 21], [25, 14]]) {
      icLine(c, '#ecf0f1', 2.5, [[4, y], [28, y]]);
      icCircle(c, '#f1c40f', x, y, 3.2);
      icCircle(c, '#1c1f26', x, y, 1.1);
    }
  },
  ok: c => { icRound(c, '#27ae60', 3, 3, 26, 26, 6); icLine(c, '#fff', 4, [[9, 16.5], [14, 21.5], [23, 11]]); },
  warn: c => {
    c.fillStyle = '#f1c40f'; c.beginPath(); c.moveTo(16, 3); c.lineTo(30, 28); c.lineTo(2, 28); c.closePath(); c.fill();
    icRound(c, '#2d3436', 14.3, 10, 3.4, 10, 1.5); icCircle(c, '#2d3436', 16, 24, 2);
  },
  hint: c => {
    icCircle(c, '#f9e79f', 16, 13, 10); icCircle(c, '#f1c40f', 16, 13, 8);
    icRect(c, '#95a5a6', 12, 22, 8, 3); icRect(c, '#7f8c8d', 12.5, 25.5, 7, 3);
    icLine(c, '#fff', 1.8, [[12, 11], [14, 8]]);
  },
  info: c => {
    icRing(c, '#f1c40f', 2.5, 16, 16, 12);
    icCircle(c, '#f1c40f', 16, 9, 1.7);
    icRound(c, '#f1c40f', 14.8, 13, 2.4, 10, 1);
  },
  heart: c => {
    c.fillStyle = '#e74c3c'; c.beginPath(); c.moveTo(16, 28); c.bezierCurveTo(2, 18, 3, 6, 10, 6); c.bezierCurveTo(13, 6, 15, 8, 16, 11);
    c.bezierCurveTo(17, 8, 19, 6, 22, 6); c.bezierCurveTo(29, 6, 30, 18, 16, 28); c.fill();
    icCircle(c, '#f5b7b1', 10.5, 11, 2.2);
  },
  // (#326: drawn, not the text arrows ← ▾ →, which some devices showed as emoji or not at all)
  back: c => icLine(c, '#ecf0f1', 4.5, [[20, 6], [10, 16], [20, 26]]),
  more: c => icFill(c, '#ecf0f1', [[7, 11], [25, 11], [16, 22]]),
  to: c => { icLine(c, '#ecf0f1', 3.5, [[5, 16], [24, 16]]); icFill(c, '#ecf0f1', [[18, 8], [28, 16], [18, 24]]); },
  undo: c => { icRing(c, '#ecf0f1', 3.5, 17, 17, 9, Math.PI * 1.05, Math.PI * 2.6); icFill(c, '#ecf0f1', [[2, 14], [10, 8], [11, 19]]); },
  redo: c => { icRing(c, '#ecf0f1', 3.5, 15, 17, 9, Math.PI * 0.4, Math.PI * 1.95); icFill(c, '#ecf0f1', [[30, 14], [22, 8], [21, 19]]); },
  sun: c => {
    for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; icLine(c, '#f9e79f', 2.5, [[16 + Math.cos(a) * 10, 16 + Math.sin(a) * 10], [16 + Math.cos(a) * 14, 16 + Math.sin(a) * 14]]); }
    icCircle(c, '#f4d03f', 16, 16, 8); icCircle(c, '#f9e79f', 14, 14, 3);
  },
  moon: c => { icCircle(c, '#f4f6f7', 16, 16, 11); icCircle(c, '#1b2631', 21, 12, 9); icCircle(c, '#d5dbdb', 11, 20, 1.6); },
  lock: c => {
    icLine(c, '#bdc3c7', 3.5, [[10, 15], [10, 11]]); icLine(c, '#bdc3c7', 3.5, [[22, 15], [22, 11]]);
    icRing(c, '#bdc3c7', 3.5, 16, 11, 6, Math.PI, Math.PI * 2);
    icRound(c, '#f1c40f', 6, 14, 20, 15, 3); icRound(c, '#d4ac0d', 6, 24, 20, 5, 2);
    icCircle(c, '#7d6608', 16, 20, 2.3); icRect(c, '#7d6608', 15, 20, 2, 5);
  },
  card: c => {
    icRound(c, '#7d6608', 7, 3, 18, 26, 3); icRound(c, '#f5e6c4', 9, 5, 14, 22, 2);
    const star = []; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 2.8 : 6.5; star.push([16 + Math.cos(a) * r, 16 + Math.sin(a) * r]); }
    icFill(c, '#e67e22', star);
  },
  menu: c => { for (const y of [8, 15, 22]) icRound(c, '#ecf0f1', 5, y, 22, 3.5, 1.7); },
  // (the editor's hand: the map moved, nothing put down) four arrows out from the middle
  move: c => {
    icLine(c, '#ecf0f1', 3, [[16, 5], [16, 27]]); icLine(c, '#ecf0f1', 3, [[5, 16], [27, 16]]);
    icFill(c, '#ecf0f1', [[16, 1], [21, 7], [11, 7]]); icFill(c, '#ecf0f1', [[16, 31], [21, 25], [11, 25]]);
    icFill(c, '#ecf0f1', [[1, 16], [7, 11], [7, 21]]); icFill(c, '#ecf0f1', [[31, 16], [25, 11], [25, 21]]);
  },
  pause: c => { icRound(c, '#ecf0f1', 8, 6, 6, 20, 1.5); icRound(c, '#ecf0f1', 18, 6, 6, 20, 1.5); },
  play: c => icFill(c, '#ecf0f1', [[9, 5], [26, 16], [9, 27]]),
  eye: c => {
    c.fillStyle = '#ecf0f1'; c.beginPath(); c.moveTo(2, 16); c.quadraticCurveTo(16, 2, 30, 16); c.quadraticCurveTo(16, 30, 2, 16); c.fill();
    icCircle(c, '#2980b9', 16, 16, 6); icCircle(c, '#1e272e', 16, 16, 3); icCircle(c, '#fff', 14, 14, 1.3);
  },
  // (#299) the world map: a paper map folded in three, a dashed way across it to a red cross, as a treasure
  // map's (the old one, land and water on the folds, read as a flag at its size)
  worldmap: c => {
    icFill(c, '#3b2a17', [[2, 6], [11, 3], [21, 6], [30, 3], [30, 27], [21, 30], [11, 27], [2, 30]]);
    icFill(c, '#f3e3b3', [[3.5, 7], [11, 4.5], [11, 25.5], [3.5, 28]]);
    icFill(c, '#dcc58c', [[11, 4.5], [21, 7.5], [21, 28.5], [11, 25.5]]);
    icFill(c, '#f3e3b3', [[21, 7.5], [28.5, 5], [28.5, 25.5], [21, 28.5]]);
    c.setLineDash([2.2, 2.2]);
    icLine(c, '#8d4a2b', 1.8, [[6, 24], [10, 18], [15, 19], [18, 13], [22, 12]]);
    c.setLineDash([]);
    icLine(c, '#e74c3c', 2.6, [[21, 8], [27, 14]]); icLine(c, '#e74c3c', 2.6, [[27, 8], [21, 14]]);
  },
  plus: c => { icRound(c, '#2c3e50', 13.5, 5, 5, 22, 2); icRound(c, '#2c3e50', 5, 13.5, 22, 5, 2); },
  minus: c => icRound(c, '#2c3e50', 5, 13.5, 22, 5, 2),
  point: c => {
    // a pointer, the arrow cursor, its tip on a tap mark (#261: a cursor, not a hand)
    icRing(c, '#f1c40f', 1.6, 7, 6, 4.5);
    icCircle(c, '#f1c40f', 7, 6, 1.6);
    c.lineJoin = 'round'; c.lineWidth = 2; c.strokeStyle = '#1c1f26'; c.fillStyle = '#ecf0f1';
    c.beginPath();
    c.moveTo(8, 7); c.lineTo(8, 27); c.lineTo(13, 22); c.lineTo(16.5, 29.5); c.lineTo(20, 28); c.lineTo(16.5, 20.5); c.lineTo(23.5, 20.5);
    c.closePath(); c.fill(); c.stroke();
  },
  reroll: c => {
    icRing(c, '#5dade2', 3, 16, 16, 10, Math.PI * 1.1, Math.PI * 1.9);
    icFill(c, '#5dade2', [[22, 4], [27, 11], [19, 11]]);
    icRing(c, '#5dade2', 3, 16, 16, 10, Math.PI * 0.1, Math.PI * 0.9);
    icFill(c, '#5dade2', [[10, 28], [5, 21], [13, 21]]);
  },
  copy: c => {
    icRound(c, '#95a5a6', 4, 6, 18, 22, 2);
    icRound(c, '#ecf0f1', 10, 5, 18, 23, 2);
    icRound(c, '#5d6d7e', 14, 3, 9, 5, 2);
    icLine(c, '#5d6d7e', 1.5, [[14, 14], [24, 14]]);
    icLine(c, '#5d6d7e', 1.5, [[14, 19], [24, 19]]);
    icLine(c, '#5d6d7e', 1.5, [[14, 24], [21, 24]]);
  },
  // (#326) a path: worn earth with a few pebbles
  path: c => {
    icFill(c, '#8a6f45', [[2, 22], [10, 8], [20, 6], [30, 10], [22, 26], [8, 28]]);
    icFill(c, '#c4aa7a', [[5, 21], [12, 11], [20, 9], [27, 12], [21, 23], [9, 25]]);
    for (const [x, y] of [[11, 18], [18, 14], [22, 19], [15, 22]]) icCircle(c, '#9a8660', x, y, 1.6);
  },
  // (#326) the music player's stop, with the play that is (a triangle)
  stop: c => { icRound(c, '#ecf0f1', 8, 8, 16, 16, 2); },
  gear: c => {
    c.fillStyle = '#95a5a6';
    for (let i = 0; i < 8; i++) {
      c.save(); c.translate(16, 16); c.rotate(i * Math.PI / 4); c.fillRect(-2.5, -14, 5, 6); c.restore();
    }
    icCircle(c, '#95a5a6', 16, 16, 10); icCircle(c, '#2c3e50', 16, 16, 4);
  },
  save: c => {
    icRound(c, '#2e86c1', 4, 4, 24, 24, 3);
    icRect(c, '#ecf0f1', 9, 4, 14, 9); icRect(c, '#2e86c1', 18, 5.5, 3, 6);
    icRect(c, '#1b4f72', 8, 17, 16, 9);
  },
  broom: c => {
    icLine(c, '#8e5a2b', 2.6, [[26, 4], [14, 18]]);
    icFill(c, '#f4d03f', [[12, 16], [18, 22], [10, 30], [3, 25]]);
    icLine(c, '#b7950b', 1, [[7, 24], [13, 19]]); icLine(c, '#b7950b', 1, [[9, 27], [15, 21]]);
  },
  swords: c => {
    c.save(); icSword(c, '#dfe6e9', '#fff'); c.restore();
    c.save(); c.translate(32, 0); c.scale(-1, 1); icSword(c, '#dfe6e9', '#fff'); c.restore();
  },
  // (#306) as in the world: a low wooden frame, a heap of dung on it
  dung_heap: c => {
    icRect(c, '#8e5a2b', 2, 20, 28, 8); c.strokeStyle = '#5c3a17'; c.lineWidth = 1; c.strokeRect(2.5, 20.5, 27, 7);
    c.fillStyle = '#5c3d16'; c.beginPath(); c.ellipse(16, 20, 11, 10, 0, Math.PI, 0); c.fill();
    c.fillStyle = '#6e4a1c'; c.beginPath(); c.ellipse(15, 14, 5, 4, 0, Math.PI, 0); c.fill();
  },
  // (#306) as it stands in the world: a timber workshop, a bench with a saw and a log by it
  // (#306) as in the world: dark stone, a slate roof, its chimney glowing, the anvil out in front
  smithy: c => {
    icHouse(c, 16, 13, 26, 20, '#4d5656', '#2c3e50', '#7f8c8d', '#34495e', '#1b2631');
    icRect(c, '#5d6d7e', 21, 1, 5, 6); icRect(c, '#e67e22', 22, 1, 3, 2);
    icFill(c, '#2c3e50', [[4, 25], [14, 25], [12, 27], [6, 27]]); icRect(c, '#2c3e50', 7, 27, 4, 3);
    icLine(c, '#95a5a6', 1, [[4, 25], [14, 25]]);
  },
  workshop: c => {
    icHouse(c, 16, 13, 26, 20, '#a0522d', '#8b4513', '#c8a46a', '#7a5230', '#5d4037');
    icRect(c, '#8e5a2b', 4, 25, 13, 4); icLine(c, '#bdc3c7', 2, [[7, 25], [14, 22]]);
    icEllipse(c, '#9b6633', 24, 27, 5, 2.5); icEllipse(c, '#d4a373', 28, 27, 1.5, 2.5);
  },
  dummy: c => {
    // a straw dummy on a post, a crossbar for arms
    icLine(c, '#8e5a2b', 3, [[16, 30], [16, 8]]);
    icLine(c, '#8e5a2b', 3, [[6, 15], [26, 15]]);
    icRound(c, '#d4ac4a', 11, 11, 10, 13, 3);
    icCircle(c, '#e2c06a', 16, 7, 4.5);
  },
  hammer: c => {
    icLine(c, '#8e5a2b', 3.5, [[7, 27], [19, 13]]);
    c.save(); c.translate(20, 11); c.rotate(Math.PI / 4.4); icRound(c, '#7f8c8d', -9, -4.5, 18, 9, 2); c.restore();
  },
  tools: c => {
    // a wrench and a hammer, crossed
    icLine(c, '#95a5a6', 3.5, [[7, 25], [21, 11]]);
    icRing(c, '#95a5a6', 3.5, 23, 9, 4, Math.PI * 0.75, Math.PI * 2.25);
    icLine(c, '#8e5a2b', 3.5, [[25, 27], [12, 13]]);
    c.save(); c.translate(11, 11); c.rotate(-Math.PI / 4); icRound(c, '#7f8c8d', -8, -4, 16, 8, 2); c.restore();
  },
  build: c => {
    // (#326) a timber frame going up (not a crane): a sill beam, two posts and the roof's rafters, and a mallet
    icRect(c, '#6d4520', 3, 25, 22, 4);
    icLine(c, '#a0522d', 3, [[6, 25], [6, 13]]); icLine(c, '#a0522d', 3, [[22, 25], [22, 13]]);
    icLine(c, '#a0522d', 3, [[4, 14], [14, 5], [24, 14]]); icLine(c, '#8b4513', 2.2, [[6, 14], [22, 14]]);
    icLine(c, '#8b4513', 2, [[7, 24], [21, 15]]);
    icLine(c, '#d2b48c', 2.6, [[29, 30], [24, 21]]);
    c.save(); c.translate(23.5, 19.5); c.rotate(-0.5); icRound(c, '#8e5a2b', -4.5, -2.6, 9, 5.2, 1.5); c.restore();
  },
  zone_wheat: c => icZone(c, 'rgba(241, 196, 15, 0.45)', '#f1c40f'),
  zone_rice: c => icZone(c, 'rgba(255, 255, 255, 0.45)', '#ffffff'),
  zone_sapling: c => icZone(c, 'rgba(46, 204, 113, 0.45)', '#2ecc71'),
  zone_apple: c => icZone(c, 'rgba(231, 76, 60, 0.45)', '#e74c3c'),
  zone_palm: c => icZone(c, 'rgba(39, 174, 96, 0.45)', '#27ae60'),
  zone_fishing: c => icZone(c, 'rgba(26, 188, 156, 0.45)', '#1abc9c'),

  // ---- The map
  hall: c => {
    icFill(c, '#c0392b', [[16, 3], [30, 12], [2, 12]]);
    icRect(c, '#d2b48c', 4, 12, 24, 14);
    for (const x of [6, 12, 18, 24]) icRect(c, '#f5e6c8', x, 13, 2.5, 12);
    icRect(c, '#8d6e63', 2, 26, 28, 4);
  },
  water: c => {
    icTile(c, '#2c83bd', '#1f618d');
    for (const y of [11, 19]) icLine(c, '#85c1e9', 2, [[8, y], [12, y - 3], [16, y], [20, y - 3], [24, y]]);
  },
  rock: c => {
    icTile(c, '#34495e', '#22313f');
    icFill(c, '#4a6278', [[8, 22], [12, 10], [18, 8], [24, 16], [22, 23]]);
  },
  sand: c => {
    icTile(c, '#c9a66b', '#a5844e');
    for (const [x, y] of [[9, 10], [20, 9], [14, 17], [23, 21], [9, 23]]) icCircle(c, '#a5844e', x, y, 1.3);
  },
  savanna: c => {
    icTile(c, '#b8a85b', '#7f7136');
    icLine(c, '#856f36', 2, [[16, 25], [16, 16]]);
    icLine(c, '#856f36', 1.5, [[16, 19], [11, 15]]);
    icLine(c, '#856f36', 1.5, [[16, 20], [21, 15]]);
    icEllipse(c, '#4f7137', 16, 12, 11, 3.5);
    icEllipse(c, '#668344', 11, 11, 5, 2.5);
    icEllipse(c, '#78904a', 21, 11, 5, 2.5);
    icLine(c, '#d7bd65', 1.5, [[7, 27], [6, 23]]);
    icLine(c, '#d7bd65', 1.5, [[7, 27], [9, 23]]);
    icLine(c, '#d7bd65', 1.5, [[26, 27], [25, 23]]);
    icLine(c, '#d7bd65', 1.5, [[26, 27], [28, 23]]);
  },
  grass_ground: c => {
    icTile(c, '#5b9848', '#3c6b31');
    for (const [x, y] of [[9, 10], [20, 9], [14, 18], [23, 21], [9, 23]]) {
      icLine(c, '#a4ce76', 1.4, [[x, y + 3], [x - 1, y], [x + 1, y + 1], [x + 2, y - 2]]);
    }
  },
  eraser: c => {
    c.save(); c.translate(16, 16); c.rotate(-Math.PI / 4);
    icRound(c, '#f1948a', -12, -6, 24, 12, 3); icRect(c, '#5dade2', -12, -6, 9, 12);
    c.restore();
  },
  tree: c => icCrown(c, '#2e7d32', '#1b5e20'),
  apple_tree: c => {
    icCrown(c, '#2e7d32', '#1b5e20');
    for (const [x, y] of [[10, 10], [18, 8], [20, 16], [12, 17]]) icCircle(c, '#e74c3c', x, y, 2.2);
  },
  cactus: c => {
    icRound(c, '#27ae60', 12.5, 4, 7, 25, 3.5);
    icRound(c, '#27ae60', 4, 11, 5, 10, 2.5); icRound(c, '#27ae60', 6, 17, 8, 4, 2);
    icRound(c, '#27ae60', 23, 8, 5, 10, 2.5); icRound(c, '#27ae60', 18, 14, 8, 4, 2);
    icLine(c, '#1e8449', 1, [[16, 7], [16, 26]]);
  },
  boulder: c => icRockLump(c, 16, 18, 1.6, '#95a5a6', '#707b7c'),
  grass: c => {
    /** @type {[number, number, string][]} */
    const blades = [[10, 18, '#27ae60'], [16, 22, '#2ecc71'], [22, 17, '#27ae60'], [13, 14, '#58d68d'], [19, 15, '#58d68d']];
    for (const [x, h, col] of blades) {
      icLine(c, col, 2.5, [[x, 28], [x + (x < 16 ? -2 : 2), 28 - h]]);
    }
  },
  berry_bush: c => {
    icCircle(c, '#1e8449', 16, 17, 12); icCircle(c, '#27ae60', 14, 15, 9);
    for (const [x, y] of [[10, 14], [17, 11], [21, 18], [13, 21], [19, 24]]) icCircle(c, '#5b6ee1', x, y, 2.4);
  },
  stick: c => { icLine(c, '#8e5a2b', 3.5, [[5, 25], [27, 8]]); icLine(c, '#8e5a2b', 2, [[17, 16], [20, 22]]); },
  // a piece of a felled tree's log: a short length of trunk, both cut ends pale, as it lies on the map
  log: c => {
    icRound(c, '#5d4037', 5, 12, 22, 9, 4);
    for (const x of [5, 27]) icEllipse(c, '#c8a46a', x, 16.5, 2.4, 4.2);
    icLine(c, '#3e2723', 1.1, [[11, 14.5], [16, 17.5]]); icLine(c, '#3e2723', 1.1, [[13, 19.5], [18, 16.5]]);
  },
  pebble: c => {
    icEllipse(c, '#95a5a6', 11, 20, 6, 4.5); icEllipse(c, '#bdc3c7', 21, 15, 5, 4); icEllipse(c, '#7f8c8d', 22, 24, 4, 3);
  },
  iron_ore: c => { icTile(c, '#34495e', '#22313f'); for (const [x, y, s] of [[8, 8, 7], [17, 12, 8], [10, 20, 6]]) icRect(c, '#aab7c3', x, y, s, s); },
  coal_ore: c => { icTile(c, '#34495e', '#22313f'); for (const [x, y, s] of [[8, 8, 7], [17, 12, 8], [10, 20, 6]]) icRect(c, '#050608', x, y, s, s); },
  iron_spawner: c => {
    icTile(c, '#34495e', '#aab7c3');
    icFill(c, '#aab7c3', [[16, 7], [22, 16], [16, 25], [10, 16]]); icRect(c, '#dfe6ed', 15, 11, 2, 5);
  },
  coal_spawner: c => {
    icTile(c, '#34495e', '#050608');
    icFill(c, '#050608', [[16, 7], [22, 16], [16, 25], [10, 16]]); icRect(c, '#6b7785', 15, 11, 2, 5);
  },
  boar: c => {
    icEllipse(c, '#6e3b1f', 15, 18, 12, 8);
    icEllipse(c, '#8d5a3b', 24, 15, 6, 5);
    icEllipse(c, '#d7a17e', 29, 16, 2.5, 2.5);
    icFill(c, '#5d2f15', [[20, 10], [23, 5], [24, 11]]);
    icCircle(c, '#1e272e', 25, 13.5, 1.2);
    icLine(c, '#f5f5f5', 1.5, [[27, 19], [28, 22]]);
    for (const x of [8, 13, 18, 21]) icRect(c, '#4e2a14', x, 24, 2.5, 5);
  },
  tent: c => {
    icFill(c, '#d35400', [[16, 4], [30, 27], [2, 27]]);
    icFill(c, '#a04000', [[16, 4], [16, 27], [2, 27]]);
    icFill(c, '#4a2511', [[16, 14], [21, 27], [11, 27]]);
  },
  enemyTent: c => {
    icFill(c, '#641e16', [[16, 4], [30, 27], [2, 27]]);
    icLine(c, '#c0392b', 2, [[16, 4], [30, 27], [2, 27], [16, 4]]);
    icFill(c, '#1e272e', [[16, 14], [21, 27], [11, 27]]);
  },
  bundle: c => {
    icRect(c, '#b9770e', 5, 9, 22, 18); icFill(c, '#d68910', [[5, 9], [10, 4], [27, 4], [27, 9]]);
    icRect(c, '#f5cba7', 14, 4, 4, 23);
  },

  // ---- Resources
  food: c => {
    c.fillStyle = '#d68910'; c.beginPath(); c.moveTo(3, 24); c.quadraticCurveTo(3, 8, 16, 8); c.quadraticCurveTo(29, 8, 29, 24); c.closePath(); c.fill();
    icRect(c, '#b9770e', 3, 22, 26, 4);
    for (const x of [10, 16, 22]) icLine(c, '#f5cba7', 1.8, [[x - 2, 17], [x + 2, 12]]);
  },
  rawMeat: c => {
    icEllipse(c, '#c0392b', 15, 17, 12, 9, -0.3); icEllipse(c, '#e6b0aa', 15, 17, 8, 5.5, -0.3);
    icEllipse(c, '#c0392b', 14, 17, 5, 3, -0.3); icCircle(c, '#fdfefe', 24, 12, 3);
  },
  rawFish: c => icFish(c, '#7fb3d5', '#5499c7'),
  wheat: c => {
    icLine(c, '#b7950b', 2, [[16, 30], [16, 8]]);
    for (let i = 0; i < 4; i++) {
      icEllipse(c, '#f4d03f', 12, 9 + i * 5, 3.5, 2.2, -0.6);
      icEllipse(c, '#f4d03f', 20, 9 + i * 5, 3.5, 2.2, 0.6);
    }
    icEllipse(c, '#f4d03f', 16, 5, 2.2, 3.5);
  },
  rice: c => {
    icLine(c, '#398b50', 2, [[16, 29], [16, 8]]);
    for (const [x, y, r] of [[19, 10, 0.2], [22, 14, 0.4], [23, 19, 0.6], [21, 24, 0.8]]) icEllipse(c, '#e6c85c', x, y, 2, 3, r);
    icLine(c, '#66a85d', 1.5, [[16, 22], [10, 15], [7, 13]]);
    icLine(c, '#66a85d', 1.5, [[16, 18], [11, 10], [9, 7]]);
    icLine(c, '#66a85d', 1.5, [[16, 25], [22, 19], [25, 16]]);
  },
  wood: c => {
    icRound(c, '#8e5a2b', 4, 9, 22, 14, 3);
    icEllipse(c, '#d4a373', 25, 16, 4.5, 7); icRing(c, '#a0522d', 1.2, 25, 16, 3, 0, Math.PI * 2);
    icLine(c, '#6d4520', 1.2, [[8, 13], [18, 13]]); icLine(c, '#6d4520', 1.2, [[10, 19], [20, 19]]);
  },
  stone: c => { icRockLump(c, 12, 20, 1.1, '#95a5a6', '#707b7c'); icRockLump(c, 21, 14, 0.9, '#bdc3c7', '#95a5a6'); },
  coin: c => {
    icCircle(c, '#f1c40f', 16, 16, 12);
    icRing(c, '#9a6f00', 2, 16, 16, 9);
    icLine(c, '#9a6f00', 2, [[16, 8], [16, 24]]);
    icLine(c, '#9a6f00', 2, [[12, 12], [20, 12]]);
    icLine(c, '#9a6f00', 2, [[12, 20], [20, 20]]);
  },
  coal: c => {
    for (const [x, y, r] of [[10, 21, 6.5], [22, 21, 6.5], [16, 12, 6.5]]) { icCircle(c, '#1e272e', x, y, r); icCircle(c, '#566573', x - 2, y - 2, 1.6); }
  },
  // (#298) a lump of iron ore as its vein looks on the map: dark rock with silver-grey chunks in it, their
  // glints lighter
  ironOre: c => {
    icRockLump(c, 16, 18, 1.5, '#5d6d7e', '#34495e');
    for (const [x, y, w] of [[8, 13, 6], [17, 10, 6], [14, 19, 7]]) icRect(c, '#aab7c3', x, y, w, w);
    for (const [x, y, w] of [[9, 14, 2.5], [18, 11, 2.5], [16, 21, 2.5]]) icRect(c, '#dfe6ed', x, y, w, w);
  },
  iron: c => {
    icFill(c, '#95a5a6', [[3, 24], [8, 13], [24, 13], [29, 24]]);
    icFill(c, '#d5dbdb', [[8, 13], [24, 13], [22, 16], [10, 16]]);
  },
  leather: c => {
    icFill(c, '#a0522d', [[6, 6], [12, 9], [20, 9], [26, 6], [24, 15], [27, 26], [20, 23], [12, 23], [5, 26], [8, 15]]);
    icLine(c, '#d4a373', 1, [[11, 12], [21, 12]]);
  },
  arrows: c => { icArrow(c, 10); icArrow(c, 22); },
  wheatSeeds: c => {
    for (const [x, y, r] of [[10, 12, 0.5], [18, 9, -0.4], [22, 18, 0.3], [13, 21, -0.6], [17, 15, 0.1]]) icEllipse(c, '#d4ac0d', x, y, 3.5, 2.2, r);
  },
  riceSeeds: c => {
    for (const [x, y, r] of [[9, 11, -0.6], [17, 9, 0.3], [23, 14, -0.2], [12, 19, 0.5], [20, 23, -0.5]]) icEllipse(c, '#d8c077', x, y, 2.6, 1.4, r);
  },
  saplings: icSprout,
  herbs: c => {
    icEllipse(c, '#27ae60', 15, 15, 7, 12, 0.6);
    icLine(c, '#1e8449', 1.6, [[7, 26], [22, 6]]);
    for (const t of [0.35, 0.55, 0.75]) icLine(c, '#1e8449', 1, [[7 + 15 * t, 26 - 20 * t], [7 + 15 * t - 4, 26 - 20 * t - 2]]);
  },
  firewood: c => {
    // split logs, stacked
    for (const [x, y] of [[6, 18], [16, 18], [11, 9]]) { icRound(c, '#a0522d', x, y, 10, 8, 2); icCircle(c, '#deb887', x + 3, y + 4, 2); }
  },
  fish_trap: c => {
    // a wicker basket in the water
    icRound(c, '#3a6e8f', 2, 18, 28, 10, 3);
    icRound(c, '#c19a6b', 7, 8, 18, 16, 6);
    for (const x of [11, 16, 21]) icLine(c, '#8e6b3d', 1.5, [[x, 9], [x, 23]]);
  },
  dock: c => {
    icRound(c, '#6d4520', 2, 9, 28, 14, 2);
    icRound(c, '#a47148', 4, 10, 24, 11, 1);
    for (const x of [9, 16, 23]) icLine(c, '#6d4520', 1.5, [[x, 10], [x, 21]]);
    icRect(c, '#8e5a2b', 14, 2, 4, 7);
    icRect(c, '#8e5a2b', 14, 23, 4, 7);
  },
  raft: c => {
    for (const x of [4, 10, 16, 22]) icRound(c, '#a47148', x, 11, 6, 12, 2);
    icLine(c, '#6d4520', 2, [[3, 10], [27, 10]]);
    icLine(c, '#6d4520', 2, [[3, 24], [27, 24]]);
  },

  worms: c => {
    c.strokeStyle = '#e8a0a0'; c.lineWidth = 4; c.lineCap = 'round'; c.beginPath();
    c.moveTo(5, 20); c.bezierCurveTo(10, 8, 14, 28, 19, 16); c.bezierCurveTo(22, 10, 26, 14, 27, 18); c.stroke();
    icCircle(c, '#1e272e', 26.5, 17, 0.9);
  },
  appleSaplings: c => { icSprout(c); icCircle(c, '#e74c3c', 23, 21, 3.5); },
  coconutSaplings: c => {
    icLine(c, '#795332', 2, [[16, 28], [16, 13]]);
    icFill(c, '#27ae60', [[16, 14], [6, 8], [12, 8], [16, 13], [20, 6], [20, 12], [16, 15], [27, 11], [22, 16], [16, 16]]);
    icCircle(c, '#795332', 21, 24, 3);
  },

  // ---- Food kinds
  berries: c => {
    for (const [x, y] of [[11, 18], [19, 19], [15, 12], [22, 12], [15, 24]]) { icCircle(c, '#3f51b5', x, y, 4.2); icCircle(c, '#7986cb', x - 1.3, y - 1.3, 1.2); }
    icLine(c, '#27ae60', 1.5, [[15, 8], [18, 3]]);
  },
  apples: c => {
    icCircle(c, '#e74c3c', 12, 18, 8); icCircle(c, '#e74c3c', 20, 18, 8);
    icLine(c, '#6d4c2f', 2, [[16, 11], [17, 5]]); icEllipse(c, '#27ae60', 21, 7, 4, 2, -0.4);
    icCircle(c, '#f5b7b1', 10, 15, 2);
  },
  coconuts: c => {
    icEllipse(c, '#795332', 16, 17, 10, 12, -0.2);
    icEllipse(c, '#b88750', 13, 13, 5, 6, -0.4);
    icCircle(c, '#3e2723', 22, 12, 1.1); icCircle(c, '#3e2723', 24, 15, 1.1); icCircle(c, '#3e2723', 21, 16, 1.1);
  },
  bread: c => {
    c.save(); c.translate(16, 16); c.rotate(-0.5);
    icRound(c, '#d68910', -14, -5.5, 28, 11, 5.5);
    for (const x of [-7, 0, 7]) icLine(c, '#f5cba7', 1.8, [[x - 2, 3], [x + 2, -3]]);
    c.restore();
  },
  cookedRice: c => {
    icFill(c, '#b97835', [[5, 17], [27, 17], [24, 26], [8, 26]]);
    icLine(c, '#e0b56d', 1.8, [[5, 17], [27, 17]]);
    for (const [x, y] of [[11, 14], [16, 12], [21, 14], [13, 17], [19, 17]]) icEllipse(c, '#fff0bd', x, y, 2.5, 1.5, -0.2);
  },
  cookedFish: c => { icFish(c, '#ca6f1e', '#a04000'); icLine(c, '#6e2c00', 1.2, [[12, 12], [12, 20]]); icLine(c, '#6e2c00', 1.2, [[17, 11], [17, 21]]); },
  cookedMeat: c => {
    icEllipse(c, '#a04000', 13, 13, 10, 8, -0.7); icEllipse(c, '#ca6f1e', 12, 12, 7, 5, -0.7);
    icLine(c, '#fdfefe', 3.5, [[19, 19], [26, 26]]); icCircle(c, '#fdfefe', 27, 25, 2.5); icCircle(c, '#fdfefe', 25, 28, 2.5);
  },

  // ---- Settlers and gear
  worker: c => drawHumanUnit(c, '#2ecc71', 0.75),
  giant: c => drawHumanUnit(c, '#27ae60', 1.05),
  ancient_stone_golem: c => {
    icFill(c, '#606966', [[7, 8], [11, 3], [21, 4], [27, 11], [25, 18], [21, 20], [23, 28], [9, 28], [11, 20], [6, 16]]);
    icFill(c, '#858d88', [[8, 8], [12, 4], [20, 5], [25, 11], [23, 17], [19, 20], [21, 27], [11, 27], [13, 19], [8, 15]]);
    icLine(c, '#d6b95d', 2, [[11, 11], [14, 11]]);
    icLine(c, '#d6b95d', 2, [[19, 11], [22, 11]]);
    icLine(c, '#555c59', 1.5, [[16, 15], [13, 18], [16, 21], [14, 24]]);
    icLine(c, '#555c59', 1.5, [[18, 19], [16, 22]]);
  },
  backpack: c => {
    icRound(c, '#a0522d', 6, 6, 20, 23, 5); icRound(c, '#8e5a2b', 9, 15, 14, 10, 3);
    icRing(c, '#6d4520', 2.5, 16, 7, 5, Math.PI, 0); icRect(c, '#f39c12', 15, 18, 2.5, 3);
  },
  shield: c => {
    icCircle(c, '#5d4037', 16, 16, 13); icCircle(c, '#8d6e63', 16, 16, 11);
    icLine(c, '#5d4037', 1.2, [[16, 5], [16, 27]]); icLine(c, '#5d4037', 1.2, [[5, 16], [27, 16]]);
    icCircle(c, '#b0bec5', 16, 16, 4);
  },
  // (#326, 27.10, 27) an iron cap with a rim and a nose guard
  helmet: c => {
    c.fillStyle = '#95a5a6'; c.strokeStyle = '#4d5660'; c.lineWidth = 1.6;
    c.beginPath(); c.arc(16, 19, 12, Math.PI, 0); c.closePath(); c.fill(); c.stroke();
    icRect(c, '#707b7c', 3, 18, 26, 3.5); icRect(c, '#707b7c', 14.5, 19, 3, 9);
    icEllipse(c, 'rgba(255, 255, 255, 0.4)', 11, 12, 4, 2, -0.5);
  },
  horned_helmet: c => {
    c.fillStyle = '#65717a'; c.strokeStyle = '#303840'; c.lineWidth = 1.6;
    c.beginPath(); c.arc(16, 19, 12, Math.PI, 0); c.closePath(); c.fill(); c.stroke();
    icRect(c, '#49545c', 3, 18, 26, 3.5);
    icLine(c, '#303840', 2.5, [[7, 13], [3, 6], [8, 9], [9, 3]]);
    icLine(c, '#303840', 2.5, [[25, 13], [29, 6], [24, 9], [23, 3]]);
    icEllipse(c, 'rgba(255, 255, 255, 0.3)', 11, 12, 4, 2, -0.5);
  },
  armor: c => {
    icFill(c, '#95a5a6', [[9, 4], [13, 6], [19, 6], [23, 4], [29, 9], [25, 14], [25, 28], [7, 28], [7, 14], [3, 9]]);
    icFill(c, '#bdc3c7', [[13, 6], [19, 6], [16, 13]]);
    icLine(c, '#707b7c', 1.2, [[16, 13], [16, 27]]);
  },
  // (#298) leather armour: a brown jerkin, stitched, studs
  leather_armor: c => {
    icFill(c, '#8d5a35', [[9, 4], [13, 6], [19, 6], [23, 4], [29, 9], [25, 14], [25, 28], [7, 28], [7, 14], [3, 9]]);
    icFill(c, '#a9714a', [[13, 6], [19, 6], [16, 12]]);
    icLine(c, '#d4a373', 1, [[9, 17], [23, 17]]);
    for (const [x, y] of [[11, 22], [21, 22], [16, 25]]) icRect(c, '#d5dbdb', x, y, 1.6, 1.6);
  },
  bone_armor: c => {
    icFill(c, '#d7c9a7', [[9, 4], [13, 6], [19, 6], [23, 4], [29, 9], [25, 14], [25, 28], [7, 28], [7, 14], [3, 9]]);
    icLine(c, '#796d56', 1.4, [[9, 12], [13, 15], [10, 19], [14, 22], [11, 26]]);
    icLine(c, '#796d56', 1.4, [[23, 12], [19, 15], [22, 19], [18, 22], [21, 26]]);
    icLine(c, '#796d56', 1.2, [[16, 11], [16, 27]]);
  },
  wateringCan: c => {
    icRound(c, '#7fa7c9', 5, 13, 16, 13, 2);
    icRing(c, '#4f7a9e', 2.5, 13, 13, 5, Math.PI, 0);
    icLine(c, '#4f7a9e', 2.5, [[21, 19], [27, 11]]); icRect(c, '#4f7a9e', 25, 8, 5, 4);
  },

  // ---- The undead
  bones: c => {
    c.save(); c.translate(16, 16); c.rotate(-0.6);
    icRound(c, '#ecf0f1', -10, -2.5, 20, 5, 2.5);
    for (const x of [-11, 11]) { icCircle(c, '#ecf0f1', x, -3, 3.2); icCircle(c, '#ecf0f1', x, 3, 3.2); }
    c.restore();
  },
  rot: c => {
    icEllipse(c, '#4a3b1f', 16, 22, 12, 6); icEllipse(c, '#6b8e23', 13, 19, 7, 4.5); icEllipse(c, '#556b2f', 20, 17, 6, 4);
    for (const [x, y] of [[10, 13], [17, 10], [23, 12]]) icCircle(c, '#9acd32', x, y, 1.6);
  },
  zombie: c => {
    icPerson(c, '#7dcea0', 0.75);
    icRect(c, '#1e272e', 11, 14, 3.5, 3.5); icRect(c, '#1e272e', 18, 15, 3.5, 2.5);
    icLine(c, '#1e272e', 1.5, [[12, 22], [16, 21], [20, 23]]);
  },
  big_zombie: c => {
    icPerson(c, '#58a77a', 1.05);
    icRect(c, '#1e272e', 9, 12, 4.5, 4.5); icRect(c, '#1e272e', 19, 13, 4.5, 3);
    icLine(c, '#1e272e', 2, [[10, 23], [16, 21], [22, 24]]);
  },
  skeleton: c => {
    icCircle(c, '#ecf0f1', 16, 13, 10); icRect(c, '#ecf0f1', 11, 20, 10, 7);
    icCircle(c, '#1e272e', 12, 13, 2.8); icCircle(c, '#1e272e', 20, 13, 2.8);
    icFill(c, '#1e272e', [[16, 16], [14.5, 19], [17.5, 19]]);
    for (const x of [13, 16, 19]) icLine(c, '#1e272e', 1, [[x, 21], [x, 26]]);
  },
  necromancer: c => {
    icFill(c, '#4a235a', [[16, 3], [27, 29], [5, 29]]);
    icCircle(c, '#1e272e', 16, 14, 4.5); icCircle(c, '#a569bd', 14.5, 14, 1); icCircle(c, '#a569bd', 17.5, 14, 1);
    icLine(c, '#8e5a2b', 2, [[27, 29], [27, 6]]); icCircle(c, '#bb8fce', 27, 6, 3.2);
  },
  grave: c => {
    icEllipse(c, '#5d4037', 16, 25, 13, 5);
    c.fillStyle = '#95a5a6'; c.beginPath(); c.moveTo(9, 25); c.lineTo(9, 11); c.arc(16, 11, 7, Math.PI, 0); c.lineTo(23, 25); c.closePath(); c.fill();
    icLine(c, '#5d6d7e', 1.8, [[16, 10], [16, 19]]); icLine(c, '#5d6d7e', 1.8, [[12.5, 13], [19.5, 13]]);
  },
  graveyard: c => {
    icRect(c, '#2c2c34', 3, 6, 26, 22);
    for (const x of [8, 16, 24]) {
      c.fillStyle = '#95a5a6'; c.beginPath(); c.moveTo(x - 3.5, 22); c.lineTo(x - 3.5, 13); c.arc(x, 13, 3.5, Math.PI, 0); c.lineTo(x + 3.5, 22); c.closePath(); c.fill();
    }
    c.strokeStyle = '#7f8c8d'; c.lineWidth = 1.5; c.strokeRect(3, 6, 26, 22);
  },
  staff: c => { icLine(c, '#8e5a2b', 3, [[8, 28], [22, 8]]); icCircle(c, '#bb8fce', 23, 7, 4.5); icCircle(c, '#e8daef', 22, 6, 1.5); },

  // (#314) the pets: a dog side on, a hellhound with horns and burning eyes, a ghost's pale sheet
  dog: c => {
    icLine(c, '#5d4037', 2.5, [[7, 15], [4, 9]]);
    icEllipse(c, '#8d6e63', 14, 18, 9, 5.5);
    for (const x of [8, 12, 17, 21]) icRect(c, '#5d4037', x - 1, 21, 2.5, 7);
    icEllipse(c, '#8d6e63', 23, 12, 5.5, 4.5); icEllipse(c, '#8d6e63', 27.5, 14, 3, 2.2);
    icEllipse(c, '#5d4037', 20.5, 12.5, 2, 4, 0.5); icCircle(c, '#1b1b1f', 29.5, 13.5, 1.1); icCircle(c, '#1b1b1f', 24.5, 11, 1);
  },
  beast: c => {
    icLine(c, '#3b0f0b', 2.5, [[7, 15], [4, 9]]); icCircle(c, '#e8572a', 4, 9, 2);
    icEllipse(c, '#7b241c', 14, 18, 9, 5.5);
    for (const x of [9, 12.5, 16]) icFill(c, '#3b0f0b', [[x - 1.5, 13.5], [x, 9.5], [x + 1.5, 13.5]]);
    for (const x of [8, 12, 17, 21]) icRect(c, '#3b0f0b', x - 1, 21, 2.5, 7);
    icEllipse(c, '#7b241c', 23, 12, 5.5, 4.5); icEllipse(c, '#7b241c', 27.5, 14, 3, 2.2);
    icFill(c, '#d5c4a1', [[21, 9], [24, 3], [25, 9]]); icCircle(c, '#ffb347', 24.5, 11, 1.4);
  },
  ghost: c => {
    c.globalAlpha = 0.9;
    c.fillStyle = '#ecf0f1'; c.beginPath(); c.moveTo(7, 16); c.arc(16, 13, 9, Math.PI, 0); c.lineTo(25, 26);
    for (let k = 0; k <= 4; k++) c.lineTo(25 - k * 4.5, k % 2 ? 23 : 28);
    c.closePath(); c.fill(); c.globalAlpha = 1;
    icEllipse(c, '#2c3e50', 13, 13, 1.8, 2.6); icEllipse(c, '#2c3e50', 19, 13, 1.8, 2.6); icEllipse(c, '#2c3e50', 16, 19, 1.6, 2);
  },

  // ---- The demons
  imp: c => {
    icFill(c, '#2c2c34', [[8, 8], [11, 2], [13, 9]]); icFill(c, '#2c2c34', [[24, 8], [21, 2], [19, 9]]);
    icPerson(c, '#e8572a', 0.75);
    icCircle(c, '#f9e79f', 12.5, 16, 1.8); icCircle(c, '#f9e79f', 19.5, 16, 1.8);
  },
  demon: c => {
    icFill(c, '#2c2c34', [[4, 9], [6, 1], [11, 7]]); icFill(c, '#2c2c34', [[28, 9], [26, 1], [21, 7]]);
    icPerson(c, '#c0392b', 1.05);
    icCircle(c, '#f9e79f', 11, 15, 2.2); icCircle(c, '#f9e79f', 21, 15, 2.2);
  },
  fire_imp: c => { ICONS.imp(c); icFlame(c, 26, 30, 0.45); },
  fireball: c => { icCircle(c, '#e67e22', 18, 18, 9); icCircle(c, '#f1c40f', 18, 18, 5); icFill(c, '#e67e22', [[11, 12], [3, 6], [13, 20]]); },
  hellgate: c => {
    icRect(c, '#3d1f1f', 3, 8, 26, 21);
    c.fillStyle = '#1e0f0f'; c.beginPath(); c.moveTo(9, 29); c.lineTo(9, 17); c.arc(16, 17, 7, Math.PI, 0); c.lineTo(23, 29); c.closePath(); c.fill();
    icFlame(c, 16, 29, 0.6);
    icFill(c, '#2c2c34', [[3, 8], [6, 1], [10, 8]]); icFill(c, '#2c2c34', [[29, 8], [26, 1], [22, 8]]);
  },
  torch: c => {
    // a torch on a stake (#257)
    icRect(c, '#6d4520', 14, 12, 4, 18);
    icRect(c, '#3e2723', 12, 10, 8, 4);
    icFlame(c, 16, 11, 0.55);
  },
  demon_den: c => {
    // a low den of dark stone, a glowing mouth (#250)
    icFill(c, '#4a2c2a', [[3, 28], [8, 12], [16, 6], [24, 12], [29, 28]]);
    icFill(c, '#e8572a', [[11, 28], [13, 19], [16, 16], [19, 19], [21, 28]]);
  },
  corpse_pit: c => {
    // a pit with a body in it (#250)
    icCircle(c, '#3b2a20', 16, 17, 13);
    icCircle(c, '#1b120d', 16, 18, 10);
    icFill(c, '#7f8c8d', [[9, 19], [14, 15], [23, 17], [21, 21], [12, 22]]);
  },
  cage: c => {
    // iron bars on a frame (#250)
    icRect(c, '#5d4037', 4, 5, 24, 3); icRect(c, '#5d4037', 4, 25, 24, 3);
    for (const x of [6, 11, 16, 21, 26]) icRect(c, '#95a5a6', x - 1, 7, 2, 19);
  },
  sacrifice_circle: c => {
    icRing(c, '#c0392b', 2.5, 16, 16, 12); icRing(c, '#7b241c', 1.5, 16, 16, 8);
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + i * Math.PI * 2 / 5;
      icCircle(c, '#f39c12', 16 + Math.cos(a) * 12, 16 + Math.sin(a) * 12, 2);
    }
  },
  portal: c => {
    icEllipse(c, '#4a235a', 16, 16, 11, 14); icEllipse(c, '#8e44ad', 16, 16, 8, 11); icEllipse(c, '#e8daef', 16, 16, 3.5, 6);
  },

  // ---- Tools and weapons (the same colours as in settlers' hands)
  axe: c => icAxe(c, '#95a5a6', '#dfe6e9'),
  iron_axe: c => icAxe(c, '#b0bec5', '#ffffff'),
  pickaxe: c => icPickaxe(c, '#95a5a6'),
  iron_pickaxe: c => { icPickaxe(c, '#b0bec5'); icLine(c, '#fff', 1, [[10, 7], [15, 4.5]]); },
  rod: c => {
    icLine(c, '#8e5a2b', 2.5, [[5, 28], [24, 4]]);
    icLine(c, '#ecf0f1', 1, [[24, 4], [27, 20]]);
    icRing(c, '#bdc3c7', 1.5, 25.5, 21.5, 2, 0, Math.PI);
    icCircle(c, '#e74c3c', 27, 15, 1.8);
  },
  medbag: c => {
    icRound(c, '#ecf0f1', 4, 9, 24, 19, 3); icRing(c, '#95a5a6', 2.5, 16, 9, 5, Math.PI, 0);
    icRect(c, '#e74c3c', 14, 12, 4, 13); icRect(c, '#e74c3c', 9.5, 16.5, 13, 4);
  },
  hoe: c => { icLine(c, '#8e5a2b', 3, [[6, 28], [22, 6]]); icFill(c, '#95a5a6', [[18, 4], [28, 6], [27, 12], [21, 9]]); },
  fist: c => {
    icRound(c, '#f5cba7', 7, 9, 18, 16, 5);
    for (const x of [9, 13.5, 18]) icLine(c, '#d4a373', 1.2, [[x + 2, 10], [x + 2, 16]]);
    icRound(c, '#f0b27a', 5, 17, 9, 6, 3);
  },
  club: c => {
    c.save(); c.translate(9.15, 22.85); c.rotate(-Math.PI / 4); c.scale(1.55, 1.55);
    icRect(c, '#6d4520', -2.5, -1.3, 6.5, 2.6);
    for (const gx of [-1.6, 0.2, 2]) icLine(c, 'rgba(0, 0, 0, 0.35)', 0.6, [[gx, -1.3], [gx + 0.8, 1.3]]);
    const head = [[4, -1.5], [8, -2.4], [12, -3], [14.5, -2.2], [15, 0], [14.5, 2.2], [12, 3], [8, 2.4], [4, 1.5]];
    icFill(c, '#8b5a2b', head);
    c.strokeStyle = 'rgba(0, 0, 0, 0.45)'; c.lineWidth = 0.8; icPath(c, head); c.stroke();
    icLine(c, 'rgba(70, 40, 15, 0.6)', 0.6, [[5, 0.4], [10, 1.4], [14, 0.6]]);
    icLine(c, 'rgba(255, 230, 190, 0.35)', 0.6, [[6, -1.2], [10, -2.3], [13.5, -1.8]]);
    icCircle(c, '#5c3a17', 10, -1.2, 0.7);
    icCircle(c, '#5c3a17', 12.6, 1.4, 0.7);
    c.restore();
  },
  sword: c => icSword(c, '#e0e0e0', '#fff'),
  iron_sword: c => icSword(c, '#b0bec5', '#eceff1'),
  katana: icKatana,
  trade: c => {
    icLine(c, '#f1c40f', 2.6, [[6, 10], [24, 10]]);
    icFill(c, '#f1c40f', [[22, 6], [28, 10], [22, 14]]);
    icLine(c, '#f1c40f', 2.6, [[26, 22], [8, 22]]);
    icFill(c, '#f1c40f', [[10, 18], [4, 22], [10, 26]]);
  },
  spear: c => icSpear(c, '#8e5a2b'),
  iron_spear: c => icSpear(c, '#7f8c8d'),
  bow: c => {
    c.strokeStyle = '#8e5a2b'; c.lineWidth = 3; c.lineCap = 'round';
    c.beginPath(); c.moveTo(7, 4); c.quadraticCurveTo(30, 16, 7, 28); c.stroke();
    icLine(c, '#ecf0f1', 1, [[7, 4], [7, 28]]);
  },
  // (#326) a crossbow, cocked: its stock, steel limbs and string, a bolt in the groove
  crossbow: c => {
    c.save(); c.translate(16, 16); c.rotate(-Math.PI / 4);
    icRect(c, '#6d4520', -11, -1.8, 22, 3.6);
    c.strokeStyle = '#7f8c8d'; c.lineWidth = 2.2; c.lineCap = 'round';
    c.beginPath(); c.moveTo(8, -9); c.quadraticCurveTo(14, 0, 8, 9); c.stroke();
    icLine(c, '#ecf0f1', 0.9, [[8, -9], [-2, 0], [8, 9]]);
    icLine(c, '#d2b48c', 1.1, [[-2, 0], [12, 0]]);
    icFill(c, '#bdc3c7', [[12, -2], [16, 0], [12, 2]]);
    c.restore();
  },
  rifle: c => {
    icFill(c, '#69583f', [[2, 13], [7, 11], [13, 13], [13, 19], [7, 21], [2, 19]]);
    icLine(c, 'rgba(221, 201, 157, 0.65)', 1, [[4, 14], [9, 14]]);
    icFill(c, '#424943', [[11, 13], [22, 13], [24, 15], [23, 18], [11, 19]]);
    icRect(c, '#596047', 18, 12, 8, 7);
    icRect(c, '#777d78', 23, 15, 7, 2);
    icRect(c, '#454b49', 29, 14, 2, 4);
    icFill(c, '#333a37', [[14, 19], [19, 19], [19, 23], [17, 27], [14, 27]]);
    icLine(c, '#252b29', 1, [[18, 13], [18, 10], [21, 10], [21, 13]]);
    icLine(c, '#252b29', 1, [[26, 13], [26, 11], [28, 11], [28, 14]]);
    for (const x of [19, 21]) icLine(c, 'rgba(190, 195, 175, 0.65)', 0.8, [[x, 13], [x + 1, 16]]);
    icRect(c, '#aeb7ad', 13, 15, 1, 1);
  },

  // ---- Buildings
  wall_wood: icWoodFence,
  wall_stone: c => {
    icRect(c, '#35434b', 3, 11, 26, 12);
    icRect(c, '#71818a', 4, 12, 24, 10);
    for (const x of [5, 11, 17, 23]) icRect(c, '#4b5961', x, 12, 1, 10);
    icRect(c, '#52616a', 12, 7, 8, 18);
    icRect(c, '#71818a', 13, 8, 6, 16);
    icLine(c, 'rgba(255, 255, 255, 0.35)', 1, [[13, 9], [18, 9]]);
    icLine(c, '#4b5961', 1, [[13, 16], [19, 16]]);
    icLine(c, '#4b5961', 1, [[13, 21], [19, 21]]);
  },
  ruin_wall: c => {
    icRect(c, '#35434b', 3, 11, 26, 12);
    icRect(c, '#71818a', 4, 12, 24, 10);
    for (const x of [5, 11, 17, 23]) icRect(c, '#4b5961', x, 12, 1, 10);
    icRect(c, '#52616a', 12, 7, 8, 18);
    icRect(c, '#71818a', 13, 8, 6, 16);
    icLine(c, 'rgba(255, 255, 255, 0.35)', 1, [[13, 9], [18, 9]]);
    icLine(c, '#4b5961', 1, [[13, 16], [19, 16]]);
    icLine(c, '#4b5961', 1, [[13, 21], [19, 21]]);
  },
  ruin_chest: c => {
    icRect(c, '#4e342e', 3, 11, 26, 17);
    icRect(c, '#8e5a2b', 4, 8, 24, 8);
    icLine(c, '#c49a58', 1.3, [[5, 10], [27, 10], [27, 15]]);
    icLine(c, '#5c3a17', 1.2, [[4, 17], [28, 17]]);
    icRect(c, '#d4ac0d', 14, 15, 4, 8);
    icRect(c, '#f4d03f', 15, 16, 2, 4);
  },
  // (#306) as in the world: a wooden base, iron points on it
  spikes: c => {
    icRect(c, '#6d4c2f', 3, 3, 26, 26);
    for (const [px, py] of [[-7, -7], [5, -7], [-7, 5], [5, 5], [-1, -1]]) icFill(c, '#b0bec5', [[16 + px - 3, 16 + py + 3], [16 + px, 16 + py - 4], [16 + px + 3, 16 + py + 3]]);
  },
  door: icWoodGate,
  // (#326) a soul: a pale drop with a tail and two dark eyes
  soul: c => {
    icFill(c, 'rgba(160, 215, 255, 0.55)', [[16, 3], [24, 14], [22, 25], [16, 29], [10, 25], [8, 14]]);
    icEllipse(c, '#e8f6ff', 16, 15, 7, 8.5);
    icCircle(c, '#34495e', 13.5, 14, 1.6); icCircle(c, '#34495e', 18.5, 14, 1.6);
    icEllipse(c, '#34495e', 16, 19, 1.6, 2.2);
  },
  // (#326) the soul lantern: a cord, an iron cap and foot, glass with a soul glowing in it
  soul_lantern: c => {
    icLine(c, '#6d4520', 1.5, [[16, 2], [16, 7]]);
    icRound(c, '#34495e', 9, 6, 14, 4, 1.5);
    icRound(c, '#aed6f1', 10, 10, 12, 15, 2);
    icEllipse(c, '#e8f6ff', 16, 17, 3.6, 5); icCircle(c, '#34495e', 14.8, 16, 0.9); icCircle(c, '#34495e', 17.2, 16, 0.9);
    icRound(c, '#34495e', 9, 24, 14, 4, 1.5);
    icLine(c, '#34495e', 1.2, [[10, 10], [10, 25]]); icLine(c, '#34495e', 1.2, [[22, 10], [22, 25]]);
  },
  whistle: c => {
    // a whistle on a cord (#248)
    icRing(c, '#c0392b', 1.5, 12, 11, 7, Math.PI * 0.9, Math.PI * 2.1);
    icRound(c, '#bdc3c7', 12, 16, 16, 8, 3);
    icRect(c, '#7f8c8d', 22, 17, 5, 6);
    icCircle(c, '#2c3e50', 17, 20, 1.6);
  },
  banner: c => {
    // a flag on a pole (#248)
    icRect(c, '#6d4520', 7, 3, 3, 27);
    icFill(c, '#c0392b', [[10, 4], [27, 7], [22, 12], [27, 17], [10, 17]]);
  },
  rope: c => {
    // a coil of rope, its end hanging out (#248)
    icRing(c, '#c8a46a', 3, 16, 15, 9);
    icRing(c, '#a07d45', 2, 16, 15, 5);
    icLine(c, '#c8a46a', 3, [[24, 18], [27, 27]]);
  },
  iron_door: c => {
    icRect(c, '#263238', 3, 7, 5, 20);
    icRect(c, '#5d6d7e', 4, 8, 3, 18);
    icRect(c, '#263238', 25, 7, 5, 20);
    icRect(c, '#5d6d7e', 26, 8, 3, 18);
    c.save();
    c.translate(7, 16);
    c.rotate(-Math.PI / 5);
    icRect(c, '#263238', 0, -7, 20, 14);
    icRect(c, '#4d5656', 1, -6, 18, 12);
    for (const x of [3, 8, 13]) icRect(c, '#9aa5a7', x, -5, 2, 10);
    icRect(c, '#7f8c8d', 1, -4, 18, 1.7);
    icRect(c, '#7f8c8d', 1, 2.5, 18, 1.7);
    for (const x of [3, 17]) { icCircle(c, '#cfd8dc', x, -3.2, 0.7); icCircle(c, '#cfd8dc', x, 3.2, 0.7); }
    c.restore();
    icRect(c, '#cfd8dc', 6, 15, 2, 2);
  },
  iron_trap: c => {
    // a jaw trap, open: a ring of iron with teeth round it (#248)
    icRing(c, '#7f8c8d', 2.5, 16, 17, 10);
    for (let i = 0; i < 10; i++) {
      const a = i / 10 * Math.PI * 2;
      icFill(c, '#bdc3c7', [[16 + Math.cos(a) * 8, 17 + Math.sin(a) * 8], [16 + Math.cos(a + 0.2) * 4.5, 17 + Math.sin(a + 0.2) * 4.5], [16 + Math.cos(a + 0.4) * 8, 17 + Math.sin(a + 0.4) * 8]]);
    }
    icCircle(c, '#5d6d7e', 16, 17, 2.5);
  },
  // (#306) as in the world: crossed logs in a ring of stones, burning
  // (#308) the weather: a cloud with rain falling, fog's drifting bands, a cloud with a bolt
  rain: c => {
    icEllipse(c, '#bdc3c7', 16, 12, 11, 7); icEllipse(c, '#d5dbdb', 12, 10, 6, 5);
    for (const [x, y] of [[9, 21], [15, 24], [21, 21], [12, 28], [19, 28]]) icLine(c, '#5dade2', 1.6, [[x, y], [x - 1.5, y + 3]]);
  },
  fog: c => {
    for (const [y, w] of [[9, 20], [15, 24], [21, 20], [27, 16]]) icLine(c, '#d5dbdb', 2.5, [[16 - w / 2, y], [16 + w / 2, y]]);
  },
  storm: c => {
    icEllipse(c, '#7f8c8d', 16, 11, 12, 7); icEllipse(c, '#95a5a6', 12, 9, 6, 5);
    icFill(c, '#f4d03f', [[17, 15], [12, 23], [16, 23], [13, 30], [21, 20], [17, 20], [20, 15]]);
  },
  campfire: c => {
    icLine(c, '#6d4520', 4, [[6, 25], [26, 15]]); icLine(c, '#6d4520', 4, [[26, 25], [6, 15]]);
    for (const [sx, sy] of [[4, 27], [11, 29], [19, 29], [27, 27]]) icCircle(c, '#7f8c8d', sx, sy, 2.5);
    icFlame(c, 16, 21, 0.95);
  },
  fire: c => icFlame(c, 16, 29, 1.45),
  // (#306) as in the world: a squat stone furnace with a domed top, glowing mouth, and chimney
  smelter: c => {
    icRect(c, '#5d6d7e', 19, 3, 7, 10); c.strokeStyle = '#2c3e50'; c.lineWidth = 1; c.strokeRect(19.5, 3.5, 6, 9);
    icRect(c, '#7f8c8d', 4, 14, 24, 14); c.strokeStyle = '#2c3e50'; c.lineWidth = 1; c.strokeRect(4.5, 14.5, 23, 13);
    c.beginPath(); c.ellipse(16, 14, 12, 9, 0, Math.PI, 0); c.closePath();
    c.fillStyle = '#95a5a6'; c.fill(); c.strokeStyle = '#2c3e50'; c.lineWidth = 1; c.stroke();
    icLine(c, 'rgba(0, 0, 0, 0.3)', 1, [[4, 19], [28, 19]]);
    icLine(c, 'rgba(0, 0, 0, 0.3)', 1, [[4, 24], [28, 24]]);
    icRound(c, '#2c1a0e', 11, 21, 10, 7, 3);
    icRound(c, 'rgba(230, 126, 34, 0.85)', 12, 22, 8, 5, 2);
    icRect(c, '#f9e79f', 14, 25, 4, 2);
  },
  // (#326, 27.10, 26) a mine: a dark way into the rock under a timber frame
  mine: c => {
    icRound(c, '#5d6d7e', 2, 6, 28, 24, 4); icRound(c, '#7f8c8d', 4, 8, 24, 20, 3);
    icFill(c, '#1b1b1b', [[9, 29], [9, 15], [16, 10], [23, 15], [23, 29]]);
    icRect(c, '#8e5a2b', 7, 13, 3, 16); icRect(c, '#8e5a2b', 22, 13, 3, 16); icRect(c, '#a0522d', 6, 11, 20, 3);
    icCircle(c, '#c0392b', 13, 25, 1.6); icCircle(c, '#34495e', 18, 26, 1.6);
  },
  // (#306) as in the world: an open storehouse, a plank floor, a back wall and a roof over its back half
  warehouse: c => {
    icRect(c, '#8a6a45', 3, 4, 26, 25); c.strokeStyle = '#5c3a17'; c.lineWidth = 1; c.strokeRect(3.5, 4.5, 25, 24);
    for (let k = -8; k <= 8; k += 4) icLine(c, 'rgba(0, 0, 0, 0.18)', 1, [[3, 16 + k], [29, 16 + k]]);
    icRect(c, '#6d4520', 3, 3, 26, 4);
    for (const [px, py] of [[4, 4], [27, 4], [4, 26], [27, 26]]) icRect(c, '#4e3016', px, py, 2.5, 3);
    icFill(c, '#7b241c', [[1, 1], [31, 1], [31, 14], [1, 14]]);
    icLine(c, 'rgba(0, 0, 0, 0.3)', 1, [[1, 7.5], [31, 7.5]]);
    icRect(c, '#a47148', 8, 19, 5, 5); icRect(c, '#95a5a6', 17, 20, 5, 4); // (what it holds)
  },
  // (#306) as in the world, from above: a plank platform on posts, braced, a railing round it
  watchtower: c => {
    for (const [px, py] of [[3, 3], [25, 3], [3, 25], [25, 25]]) icRect(c, '#5d3a1a', px, py, 4, 4);
    icLine(c, '#6d4520', 2, [[5, 5], [27, 27]]); icLine(c, '#6d4520', 2, [[27, 5], [5, 27]]);
    icRect(c, '#a47148', 5, 5, 22, 22);
    for (let i = -6; i <= 6; i += 4) icLine(c, 'rgba(92, 58, 23, 0.55)', 1, [[5, 16 + i], [27, 16 + i]]);
    c.strokeStyle = '#4e2f14'; c.lineWidth = 2; c.strokeRect(5, 5, 22, 22);
    for (const [px, py] of [[5, 5], [27, 5], [5, 27], [27, 27]]) icCircle(c, '#3e2723', px, py, 2);
  }
};

// ---- Rendering icons

export const iconCanvases = {};
export function getIconCanvas(name) {
  if (iconCanvases[name]) return iconCanvases[name];
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = ICON_PIXELS;
  const c = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  c.scale(ICON_PIXELS / 32, ICON_PIXELS / 32);
  (ICONS[name] || ICONS.warn)(c);
  iconCanvases[name] = canvas;
  return canvas;
}

export function drawIcon(context, name, x, y, size) {
  context.drawImage(getIconCanvas(name), x - size / 2, y - size / 2, size, size);
}

export const ICON_TOKEN = /\[\[([\w]+)\]\]/g;
// a price's part, {{resource:amount}} (formatCost): drawn as the amount and the resource's icon, in a span
// of its own, so a button can show which part the stock is short of (refreshAffordability in ui/widgets.js)
export const COST_TOKEN = /\{\{(\w+):([\d.]+)\}\}/g;
export const expandCostTokens = text => String(text).replace(COST_TOKEN, (_, id, amount) => `${amount}${getResourceIcon(id)}`);
export const escapeHtml = text => String(text).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);

export function iconHtml(name) {
  return `<i class="ic ic-${name}"></i>`;
}

// Text with [[icon]] marks as HTML: the text escaped, the marks as icons
export function richText(text) {
  return escapeHtml(text)
    .replace(COST_TOKEN, (_, id, amount) => `<span class="cost-part" data-res="${id}" data-amount="${amount}">${amount}${richText(getResourceIcon(id))}</span>`)
    .replace(ICON_TOKEN, (_, name) => iconHtml(name));
}

// The text without its icons, for where only plain text goes (tooltips, placeholders)
export function plainText(text) {
  return expandCostTokens(text).replace(ICON_TOKEN, '').replace(/\s{2,}/g, ' ').trim();
}

export function setRichText(element, text) {
  element.innerHTML = richText(text);
}

// Text with [[icon]] marks on the canvas, in the current font, fillStyle and textAlign (left/center)
export function fillRichText(context, text, x, y) {
  const parts = expandCostTokens(text).split(ICON_TOKEN); // text, icon name, text, icon name...
  const size = parseFloat(/(\d+(\.\d+)?)px/.exec(context.font)?.[1] || '12') * 1.15;
  const width = parts.reduce((sum, part, i) => sum + (i % 2 ? size : context.measureText(part).width), 0);
  const align = context.textAlign;
  let left = align === 'center' ? x - width / 2 : align === 'right' || align === 'end' ? x - width : x;
  context.textAlign = 'left';
  parts.forEach((part, i) => {
    if (i % 2) { drawIcon(context, part, left + size / 2, y - size * 0.35, size); left += size; }
    else if (part) { context.fillText(part, left, y); left += context.measureText(part).width; }
  });
  context.textAlign = align;
}

export function getResourceIconName(resourceKey) {
  // a whole thing carried to the armory: 'armory:<category>:<id>' (#261)
  const [armory, category, id] = resourceKey.split(':');
  if (armory === 'armory' && GAME_CONFIG[category] && GAME_CONFIG[category][id]) return GAME_CONFIG[category][id].icon;
  const known = GAME_CONFIG.resources[resourceKey] || GAME_CONFIG.foodKinds[resourceKey];
  return known ? known.icon : 'bundle';
}

export function getResourceIcon(resourceKey) {
  const resource = GAME_CONFIG.resources[resourceKey];
  return resource ? `[[${resource.icon}]]` : resourceKey;
}

// What this file sets up as the game starts (called by app/boot.js)
export function initIcons() {
  // The icons as CSS classes (.ic-name), so HTML anywhere can show one with <i class="ic ic-name">
  (function makeIconStyles() {
    const rules = Object.keys(ICONS).map(name => `.ic-${name}{background-image:url(${getIconCanvas(name).toDataURL()})}`);
    const style = document.createElement('style');
    style.textContent = `.ic{display:inline-block;width:1.15em;height:1.15em;vertical-align:-0.2em;background-size:contain;background-repeat:no-repeat;background-position:center}${rules.join('')}`;
    document.head.appendChild(style);
  })();
}
