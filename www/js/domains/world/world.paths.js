// Paths (#248): ground settlers walk a lot gets trodden, the grass dry and worn, a path showing between the
// buildings and to the town hall. Only in the base. Each tile's wear goes up a little each time a settler
// is seen walking on it (GAME_CONFIG.paths) and fades slowly when it isn't; past `shows` it's drawn,
// darker the more worn

import { GAME_CONFIG } from '../../content/configs/index.js';
import { TILE_SIZE, game, getGridPos, getTileIndex, townHall, worldEpoch } from '../../engine/world/index.js';
import { ctx, getViewRect, glLayer, glReady, screenPixelRatio } from '../../engine/platform/index.js';
import { getBaseRadius } from '../conflict/combat/index.js';
import { tileVariantHash } from './world.draw.js';

const config = () => GAME_CONFIG.paths;
// Bumped only when a tile crosses a visible threshold (shown, pebbles, or core) so the WebGL path layer isn't
// repainted and re-uploaded to the GPU 6 times a second when nothing visibly changed
let pathsVersion = 0;
const pathStage = (w, shows) => {
  if (!(w >= shows)) return 0;
  const a = (w - shows) / (1 - shows);
  return a > 0.5 ? 3 : a >= 0.4 ? 2 : 1;
};

// (#306) a field is no road: the tiles of a plot or a marked zone take no wear and draw none, so no trodden
// lanes come up between the wheat
function fieldTiles() {
  const keys = new Set();
  for (const f of [...game.farmPlots, ...game.farmZones]) keys.add(`${Math.round((f.x - TILE_SIZE / 2) / TILE_SIZE)},${Math.round((f.y - TILE_SIZE / 2) / TILE_SIZE)}`);
  return keys;
}

export function tickPaths() {
  if (game.gameMode !== 'endless') return;
  const c = config();
  game.paths = game.paths || {};
  if (game.pathTick % c.everyTicks === 0) {
    const base = getBaseRadius(), tiles = getTileIndex(), fields = fieldTiles();
    for (const s of game.settlers) {
      if (s.ghostly) continue; // (#326: a ghost treads no path)
      const was = s.pathSeen; // (kept on the settler, so a loaded game wears its paths as the saved one would have)
      s.pathSeen = { x: s.x, y: s.y };
      if (!was || Math.hypot(s.x - was.x, s.y - was.y) < c.minStep) continue; // (standing: no wear)
      if (Math.hypot(s.x - townHall.x, s.y - townHall.y) > base) continue; // (only in the base)
      const g = getGridPos(s.x, s.y), key = `${g.gx},${g.gy}`;
      if (tiles.buildings.has(`${g.gx * TILE_SIZE + 15},${g.gy * TILE_SIZE + 15}`)) continue;
      if (fields.has(key)) continue;
      const before = game.paths[key] || 0;
      const after = Math.min(1, before + c.wear);
      game.paths[key] = after;
      if (pathStage(before, c.shows) !== pathStage(after, c.shows)) pathsVersion++;
    }
  }
  if (game.pathTick % c.fadeTicks === 0) {
    for (const key of Object.keys(game.paths)) {
      const before = game.paths[key];
      const after = before - c.fade;
      if (after <= 0) delete game.paths[key];
      else game.paths[key] = after;
      if (pathStage(before, c.shows) !== pathStage(after, c.shows)) pathsVersion++;
    }
  }
}

// Under everything but the grass: worn tiles joined into one trodden path (#279: drawn as one stroke, so
// where it runs on or crosses itself it doesn't come out in darker blotches and squares). A darker worn edge, a
// dry earth body, and a bare middle where it's walked most; each tile's centre nudged a little so the path
// wanders, a few pebbles on the worn bits
// (#326) What shows as path: each worn tile (strength by its wear) and each the player marked by hand (full). Worked out
// again a few times a second
/** @type {{ key: string, tiles: Map<string, number>, bins: Map<string, { gx: number, gy: number, a: number }[]> }} */
let shown = { key: '', tiles: new Map(), bins: new Map() };
function pathStrengths() {
  const key = `${worldEpoch()}|${pathsVersion}|${(game.pathZones || []).length}|${Object.keys(game.paths || {}).length}|${game.farmPlots.length}|${game.farmZones.length}`;
  if (shown.key === key) return shown.tiles;
  const shows = config().shows, fields = fieldTiles(), worn = game.paths || {};
  /** @type {Map<string, number>} */
  const base = new Map();
  for (const [k, w] of Object.entries(worn)) if (w >= shows && !fields.has(k)) base.set(k, Math.min(1, (w - shows) / (1 - shows)));
  for (const z of game.pathZones || []) {
    const k = `${Math.floor(z.x / TILE_SIZE)},${Math.floor(z.y / TILE_SIZE)}`;
    if (!fields.has(k)) base.set(k, 1);
  }
  // Index path tiles once per update. At maximum zoom-out the map may contain thousands
  // of worn tiles, while only a few screen-sized bins are needed for this frame.
  const bins = new Map();
  for (const [tile, a] of base) {
    const comma = tile.indexOf(','), gx = Number(tile.slice(0, comma)), gy = Number(tile.slice(comma + 1));
    const bin = `${Math.floor(gx / 16)},${Math.floor(gy / 16)}`;
    let list = bins.get(bin);
    if (!list) bins.set(bin, list = []);
    list.push({ gx, gy, a });
  }
  shown = { key, tiles: base, bins }; // (#326, 27.10: no tiles filled in round the worn ones any more, corners or blocks)
  return base;
}

// Whether (x, y) shows as path (worn, marked, or filled in)
export const isPathTile = (x, y) => pathStrengths().has(`${Math.floor(x / TILE_SIZE)},${Math.floor(y / TILE_SIZE)}`);

export function drawPaths() {
  const strengths = pathStrengths(), bins = shown.bins;
  const strength = (gx, gy) => strengths.get(`${gx},${gy}`) || 0;
  const at = (gx, gy) => { const h = tileVariantHash(gx, gy); return { x: gx * TILE_SIZE + 15 + (h % 7) - 3, y: gy * TILE_SIZE + 15 + ((h >> 3) % 7) - 3 }; };
  const view = getViewRect(30), gx0 = Math.max(0, Math.floor(view.x0 / TILE_SIZE)), gy0 = Math.max(0, Math.floor(view.y0 / TILE_SIZE));
  const gx1 = Math.floor(view.x1 / TILE_SIZE), gy1 = Math.floor(view.y1 / TILE_SIZE), tiles = [];
  for (let by = Math.floor(gy0 / 16); by <= Math.floor(gy1 / 16); by++) {
    for (let bx = Math.floor(gx0 / 16); bx <= Math.floor(gx1 / 16); bx++) {
      const bin = bins.get(`${bx},${by}`);
      if (bin) for (const tile of bin) if (tile.gx >= gx0 && tile.gx <= gx1 && tile.gy >= gy0 && tile.gy <= gy1) tiles.push(tile);
    }
  }
  if (!tiles.length) return;
  if (glReady()) { drawPathsOnCard(tiles, strength, at); return; }
  paintPaths(ctx, tiles, strength, at);
}

// (with the ground on the graphics card's canvas, under this one, a path drawn here lay over the rocks, bushes and trees there:
// Lima. There it's a layer of its own, painted at the screen's size, laid between the grass and the sand, water and rock; painted
// again and handed over only when the view or the paths changed)
/** @type {{ canvas: HTMLCanvasElement, g: CanvasRenderingContext2D, key: string } | null} */
let cardLayer = null;
/** @param {{ gx: number, gy: number, a: number }[]} tiles @param {(gx: number, gy: number) => number} strength @param {(gx: number, gy: number) => { x: number, y: number }} at */
function drawPathsOnCard(tiles, strength, at) {
  const scale = 1 / Math.max(1, screenPixelRatio); // (a CSS pixel to a pixel: soft enough, a quarter of a dense screen's)
  const width = Math.max(1, Math.ceil(ctx.canvas.width * scale)), height = Math.max(1, Math.ceil(ctx.canvas.height * scale));
  if (!cardLayer) {
    const canvas = document.createElement('canvas'), g = canvas.getContext('2d');
    if (!g) return;
    cardLayer = { canvas, g, key: '' };
  }
  const { canvas, g } = cardLayer, m = ctx.getTransform();
  const key = `${width}x${height}|${m.a},${m.d},${m.e},${m.f}|${shown.key}`, changed = key !== cardLayer.key;
  if (changed) {
    cardLayer.key = key;
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, width, height);
    g.setTransform(new DOMMatrix([scale, 0, 0, scale, 0, 0]).multiply(m));
    paintPaths(g, tiles, strength, at);
  }
  glLayer(canvas, width / scale, height / scale, 1, changed);
}

/** @param {CanvasRenderingContext2D} c @param {{ gx: number, gy: number, a: number }[]} tiles @param {(gx: number, gy: number) => number} strength @param {(gx: number, gy: number) => { x: number, y: number }} at */
function paintPaths(c, tiles, strength, at) {
  // one path of segments to each worn neighbour (right, below; a diagonal only where no corner joins them)
  /** @type {number[][]} */
  const all = [], core = [];
  for (const { gx, gy, a } of tiles) {
    const p = at(gx, gy);
    all.push([p.x, p.y, p.x + 0.01, p.y]); // (a lone tile: a round dot)
    for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [-1, 1]]) {
      const b = strength(gx + dx, gy + dy);
      if (!b) continue;
      if (dx && dy && (strength(gx + dx, gy) || strength(gx, gy + dy))) continue;
      const q = at(gx + dx, gy + dy);
      all.push([p.x, p.y, q.x, q.y]);
      if (Math.min(a, b) > 0.5) core.push([p.x, p.y, q.x, q.y]);
    }
  }
  const stroke = (segments, color, width) => {
    c.beginPath();
    for (const [x1, y1, x2, y2] of segments) { c.moveTo(x1, y1); c.lineTo(x2, y2); }
    c.strokeStyle = color; c.lineWidth = width; c.stroke();
  };
  c.save();
  c.lineCap = 'round'; c.lineJoin = 'round';
  // (#326, 27.10) trodden grass rather than a sand road: a darker, duller earth that sits in the meadow, a soft edge of
  // flattened grass, and only the most walked bare in the middle
  stroke(all, 'rgba(34, 46, 22, 0.30)', 22);
  stroke(all, 'rgba(86, 82, 54, 0.42)', 15);
  if (core.length) stroke(core, 'rgba(112, 100, 70, 0.35)', 6);
  c.fillStyle = 'rgba(70, 64, 48, 0.5)';
  for (const { gx, gy, a } of tiles) {
    const h = tileVariantHash(gx, gy);
    if (a < 0.4 || h % 3) continue;
    const p = at(gx, gy);
    c.fillRect(p.x + (h % 11) - 5, p.y + ((h >> 4) % 9) - 4, 1.6, 1.4);
    c.fillRect(p.x - (h % 5) + 1, p.y + ((h >> 2) % 7) - 6, 1.2, 1.2);
  }
  c.restore();
}
