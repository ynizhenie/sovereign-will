// (#299) A big map is a continent: land in the sea, never touching the map's edge; its selected outline is shaped by seeded noise.
// Its land in biomes by height and wetness (GAME_CONFIG.continent): mountains (natural rock) the highest,
// desert the driest, forest the wettest, savanna the next-driest, grassland the rest, lakes in low wet hollows
// that may reach the sea; sand along coasts.
// What grows on each biome by its own chances per tile. The base starts on grassland or savanna well away from the sea,
// with rock and ore near by. A smaller map is made as before (world.generator.js).

import { GAME_CONFIG } from '../../content/configs/index.js';
import { DEFAULT_CONTINENT_SHAPE, TILE_SIZE, centralLakeIslandThresholdForSeed, continentBayAnglesForSeed, continentShapeCountForSeed, continentShapeElevation, game, getGridPos, isCentralContinentIsland, isCentralContinentLake, isContinentShape, rand, reachableLandFromMainland, removeIsolatedLandCells, resetTileIndex, townHall } from '../../engine/world/index.js';
import { camera } from '../../engine/platform/index.js';
import { addMapResource } from '../economy/gathering/index.js';
import { placeAppleTrees } from '../economy/farming/index.js';
import { isSpawnSpotFree } from '../economy/building/index.js';
import { clearTownHallWater, ORE_KINDS, getOreSpawnerCount, makeForestLobes, markDesertUnderRocks, placeLakeBeaches, placeOreSpawners, startingBoarCount, touchesWaterCorner } from './world.generator.js';

const config = () => GAME_CONFIG.continent;

export const isContinentMap = () => Math.min(game.COLS, game.ROWS) >= config().from;

// a tile's biome
const SEA = 0, LAKE = 1, GRASS = 2, FOREST = 3, DESERT = 4, MOUNTAIN = 5, SAVANNA = 6;
const BIOME_TABLE = { [GRASS]: 'grassland', [FOREST]: 'forest', [DESERT]: 'desert', [SAVANNA]: 'savanna' };

// Smooth noise 0..1 from the world's random (so a seed makes the same continent): values on a lattice,
// blended between; fbm adds octaves of it, each finer and fainter
function makeNoise() {
  const perm = new Uint8Array(512), values = new Float32Array(256);
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  for (let i = 0; i < 256; i++) values[i] = rand();
  const at = (x, y) => values[perm[(x & 255) + perm[y & 255]]];
  const smooth = t => t * t * (3 - 2 * t);
  const noise = (x, y) => {
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = smooth(x - x0), fy = smooth(y - y0);
    const a = at(x0, y0), b = at(x0 + 1, y0), c = at(x0, y0 + 1), d = at(x0 + 1, y0 + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
  return (x, y, octaves = 4) => {
    let sum = 0, amp = 1, norm = 0, f = 1;
    for (let o = 0; o < octaves; o++) { sum += noise(x * f + o * 17.3, y * f + o * 31.7) * amp; norm += amp; amp *= 0.5; f *= 2; }
    return sum / norm;
  };
}

// A tile goes with most of the nine round it (itself too): the single notches and spurs of a coast smoothed away.
// `allowed` says where it may become 1.
/** @param {Uint8Array} mask @param {number} cols @param {number} rows @param {(i: number) => boolean} allowed */
function smoothMask(mask, cols, rows, allowed) {
  const was = mask.slice();
  for (let gy = 1; gy < rows - 1; gy++) {
    for (let gx = 1; gx < cols - 1; gx++) {
      let count = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) count += was[(gy + dy) * cols + gx + dx];
      const i = gy * cols + gx;
      mask[i] = count >= 5 && allowed(i) ? 1 : 0;
    }
  }
}

// The joined pieces (side by side) of a mask, each a list of its tiles
/** @param {Uint8Array} mask @param {number} cols @param {number} rows @returns {number[][]} */
function blobsOf(mask, cols, rows) {
  const seen = new Uint8Array(mask.length), blobs = [];
  for (let s = 0; s < mask.length; s++) {
    if (!mask[s] || seen[s]) continue;
    const blob = [s];
    seen[s] = 1;
    for (let k = 0; k < blob.length; k++) {
      const c = blob[k], gx = c % cols, gy = (c - gx) / cols;
      for (const [x, y] of [[gx + 1, gy], [gx - 1, gy], [gx, gy + 1], [gx, gy - 1]]) {
        if (x < 0 || y < 0 || x >= cols || y >= rows) continue;
        const j = y * cols + x;
        if (mask[j] && !seen[j]) { seen[j] = 1; blob.push(j); }
      }
    }
    blobs.push(blob);
  }
  return blobs;
}

function fillTinyLandIslands(lake, land, cols, rows, preserve = () => false) {
  const nonLakeLand = new Uint8Array(land.length);
  for (let i = 0; i < land.length; i++) if (land[i] && !lake[i]) nonLakeLand[i] = 1;
  for (const blob of blobsOf(nonLakeLand, cols, rows)) {
    if (blob.length > 3 || blob.some(preserve)) continue;
    let enclosed = true;
    for (const i of blob) {
      const gx = i % cols, gy = Math.floor(i / cols);
      for (const [x, y] of [[gx + 1, gy], [gx - 1, gy], [gx, gy + 1], [gx, gy - 1]]) {
        if (x < 0 || y < 0 || x >= cols || y >= rows || !lake[y * cols + x]) enclosed = false;
      }
    }
    if (enclosed) for (const i of blob) lake[i] = 1;
  }
}

// The value below which `share` of the values are (of a sample of them)
function quantile(values, share) {
  const sample = [];
  const step = Math.max(1, Math.floor(values.length / 20000));
  for (let i = 0; i < values.length; i += step) sample.push(values[i]);
  sample.sort((a, b) => a - b);
  return sample[Math.min(sample.length - 1, Math.max(0, Math.floor(share * sample.length)))];
}

// (#326) in steps, a yield between its parts, each with how far along it is: the loading screen draws a frame between them (#322: it was one block, seconds on a slow phone)
export function* generateContinent() {
  const C = config(), shape = isContinentShape(C.shape) ? C.shape : DEFAULT_CONTINENT_SHAPE;
  const islandSetting = Number(C.islands);
  const islandAmount = ['endless', 'editor'].includes(game.gameMode) && Number.isFinite(islandSetting)
    ? Math.max(0, Math.min(1, islandSetting))
    : 0;
  const islandThreshold = centralLakeIslandThresholdForSeed(game.worldSeed.value);
  const shapeCount = continentShapeCountForSeed(shape, game.worldSeed.value);
  const bayAngles = shape === 'bays' ? continentBayAnglesForSeed(game.worldSeed.value) : null;
  const cols = game.COLS, rows = game.ROWS, n = cols * rows, side = Math.min(cols, rows);
  const shapeNoise = makeNoise(), warpNoise = makeNoise(), heightNoise = makeNoise(), wetNoise = makeNoise(), hollowNoise = makeNoise();
  const at = (gx, gy) => gy * cols + gx;
  const scale = 6 / side; // (the noise's features a sixth of the map across)

  // ---- The land: an oval, stretched and turned, its coast warped by noise; the sea at the edges
  yield 0.12;
  const cx = cols * (0.5 + (rand() - 0.5) * 0.08), cy = rows * (0.5 + (rand() - 0.5) * 0.08);
  const turn = rand() * Math.PI, rx = cols * (0.41 + rand() * 0.05), ry = rows * (0.35 + rand() * 0.07);
  const margin = Math.max(5, Math.round(side * C.margin));
  const elevation = new Float32Array(n), land = new Uint8Array(n), islandMask = new Uint8Array(n);
  const islandX = new Float32Array(n), islandY = new Float32Array(n);
  const cos = Math.cos(turn), sin = Math.sin(turn);
  for (let gy = 0; gy < rows; gy++) {
    for (let gx = 0; gx < cols; gx++) {
      const wx = gx + (warpNoise(gx * scale * 1.5, gy * scale * 1.5) - 0.5) * cols * 0.14;
      const wy = gy + (warpNoise(gx * scale * 1.5 + 50, gy * scale * 1.5 + 50) - 0.5) * rows * 0.14;
      const dx = wx - cx, dy = wy - cy;
      const u = dx * cos + dy * sin, v = -dx * sin + dy * cos;
      let e = continentShapeElevation(shape, u / rx, v / ry, shapeNoise(gx * scale, gy * scale), shapeCount ?? undefined, bayAngles, islandAmount);
      const fromEdge = Math.min(gx, gy, cols - 1 - gx, rows - 1 - gy);
      if (fromEdge < margin) e = -1;
      else e -= Math.max(0, (margin * 2 - fromEdge) / (margin * 2)) * 0.7; // (thinning out towards the edge)
      const i = at(gx, gy);
      islandX[i] = shape === 'crescent' ? u / rx : (gx - cx) / rx;
      islandY[i] = shape === 'crescent' ? v / ry : (gy - cy) / ry;
      const islandNoise = shapeNoise(gx * scale * 3, gy * scale * 3);
      if (fromEdge >= margin &&
          isCentralContinentIsland(shape, islandX[i], islandY[i], islandAmount, islandNoise, islandThreshold)) {
        e = Math.max(e, 0.09);
        islandMask[i] = 1;
      }
      elevation[i] = e;
      land[i] = e > 0.08 ? 1 : 0;
    }
  }
  smoothMask(land, cols, rows, i => elevation[i] > -1); // (not into the sea round the edge)
  for (let i = 0; i < n; i++) if (islandMask[i]) land[i] = 1;
  if (!game.plagueMode && config().removeIsolatedLandCells !== false) removeIsolatedLandCells(land, cols, rows);
  // Keep the main land mass for the starting area; the setting controls which detached islands survive.
  const mass = new Int32Array(n).fill(-1), sizes = [];
  for (let i = 0; i < n; i++) {
    if (!land[i] || mass[i] !== -1) continue;
    const id = sizes.length, queue = [i];
    mass[i] = id;
    for (let k = 0; k < queue.length; k++) {
      const c = queue[k], gx = c % cols, gy = (c - gx) / cols;
      for (const [x, y] of [[gx + 1, gy], [gx - 1, gy], [gx, gy + 1], [gx, gy - 1]]) {
        if (x < 0 || y < 0 || x >= cols || y >= rows) continue;
        const j = at(x, y);
        if (land[j] && mass[j] === -1) { mass[j] = id; queue.push(j); }
      }
    }
    sizes.push(queue.length);
  }
  const main = sizes.indexOf(Math.max(...sizes));
  const minimumIslandSize = islandAmount > 0 ? Math.max(30, Math.round(110 - islandAmount * 80)) : 30;
  const seededIslandMasses = new Uint8Array(sizes.length);
  for (let i = 0; i < n; i++) if (islandMask[i] && mass[i] !== -1) seededIslandMasses[mass[i]] = 1;
  for (let i = 0; i < n; i++) {
    if (land[i] && mass[i] !== main &&
        ((shape === 'archipelago' && islandAmount === 0) ||
          (sizes[mass[i]] < minimumIslandSize && !seededIslandMasses[mass[i]]))) land[i] = 0;
  }
  const mainland = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (land[i] && mass[i] === main) mainland[i] = 1;

  // ---- How far each land tile is from the sea
  yield 0.21;
  const coast = new Int16Array(n).fill(-1), queue = [];
  for (let i = 0; i < n; i++) if (!land[i]) { coast[i] = 0; queue.push(i); }
  for (let k = 0; k < queue.length; k++) {
    const c = queue[k], gx = c % cols, gy = (c - gx) / cols;
    for (const [x, y] of [[gx + 1, gy], [gx - 1, gy], [gx, gy + 1], [gx, gy - 1]]) {
      if (x < 0 || y < 0 || x >= cols || y >= rows) continue;
      const j = at(x, y);
      if (coast[j] === -1) { coast[j] = coast[c] + 1; queue.push(j); }
    }
  }

  // ---- Biomes: by height (with its own noise) and wetness, each the share the config asks of the land
  yield 0.29;
  const height = new Float32Array(n), wet = new Float32Array(n), hollow = new Float32Array(n);
  const landTiles = [];
  for (let gy = 0; gy < rows; gy++) {
    for (let gx = 0; gx < cols; gx++) {
      const i = at(gx, gy);
      if (!land[i]) continue;
      landTiles.push(i);
      // (ranges here and there, a little more inland)
      height[i] = elevation[i] * 0.25 + heightNoise(gx * scale * 2.6, gy * scale * 2.6) + (heightNoise(gx * scale * 9, gy * scale * 9) - 0.5) * 0.15;
      wet[i] = wetNoise(gx * scale * 1.3, gy * scale * 1.3);
      hollow[i] = hollowNoise(gx * scale * 3, gy * scale * 3) * (1 - Math.min(1, height[i]));
    }
  }
  /** @param {Float32Array} values @param {number} share @returns {number} */
  const pick = (values, share) => quantile(landTiles.map(i => values[i]), share);
  const mountainAt = pick(height, 1 - C.mountains), desertAt = pick(wet, C.desert), forestAt = pick(wet, 1 - C.forest);
  const savannaAt = pick(wet, Math.min(C.desert + C.savanna, 1 - C.forest));
  // Lakes follow the low wet hollows; ones near the shore may join the sea.
  const lakeCandidates = landTiles;
  const lakeShare = Math.max(0, Math.min(1, C.lakes));
  const lakeAt = lakeCandidates.length && lakeShare
    ? quantile(lakeCandidates.map(i => hollow[i]), 1 - Math.min(1, lakeShare * landTiles.length / lakeCandidates.length))
    : Infinity;
  const lake = new Uint8Array(n);
  for (const i of lakeCandidates) if (hollow[i] >= lakeAt && height[i] < mountainAt) lake[i] = 1;
  smoothMask(lake, cols, rows, i => land[i] === 1 && height[i] < mountainAt);
  for (const blob of blobsOf(lake, cols, rows)) {
    if (blob.length < 4) for (const i of blob) lake[i] = 0;
  }
  const biome = new Uint8Array(n); // (SEA)
  const centralLake = new Uint8Array(n);
  for (const i of landTiles) {
    biome[i] = height[i] >= mountainAt ? MOUNTAIN : lake[i] ? LAKE :
      wet[i] <= desertAt ? DESERT : wet[i] >= forestAt ? FOREST : wet[i] <= savannaAt ? SAVANNA : GRASS;
  }
  if (shape === 'lake') {
    for (const i of landTiles) {
      const gx = i % cols, gy = Math.floor(i / cols);
      const lakeNoise = shapeNoise(gx * scale * 3, gy * scale * 3);
      if (isCentralContinentLake(shape, islandX[i], islandY[i], lakeNoise, islandAmount, islandThreshold)) {
        biome[i] = LAKE;
        centralLake[i] = 1;
      }
    }
    const lakeInterior = new Uint8Array(n), landInside = new Uint8Array(n);
    for (const i of landTiles) {
      const gx = i % cols, gy = Math.floor(i / cols);
      if (Math.hypot((gx - cx) / (rx * 0.3), (gy - cy) / (ry * 0.34)) < 1.6) lakeInterior[i] = 1;
      if (biome[i] !== LAKE) landInside[i] = 1;
    }
    const reachable = reachableLandFromMainland(landInside, mainland, lakeInterior, cols, rows);
    for (const i of landTiles) {
      const gx = i % cols, gy = Math.floor(i / cols);
      if (!lakeInterior[i] || !landInside[i] || reachable[i] ||
          isCentralContinentIsland(shape, islandX[i], islandY[i], islandAmount,
            shapeNoise(gx * scale * 3, gy * scale * 3), islandThreshold)) continue;
      biome[i] = LAKE;
      centralLake[i] = 1;
    }
  }

  for (const i of landTiles) if (biome[i] === LAKE) lake[i] = 1;

  // A coastal lake keeps its own shape and can spill one tile into the sea; no channel is carved to join it.
  const lakeInSea = new Uint8Array(n);
  for (const i of landTiles) {
    if (biome[i] !== LAKE || coast[i] !== 1) continue;
    const gx = i % cols, gy = Math.floor(i / cols);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = gx + dx, y = gy + dy;
      if (x >= 0 && y >= 0 && x < cols && y < rows && !land[at(x, y)]) lakeInSea[at(x, y)] = 1;
    }
  }
  for (let i = 0; i < n; i++) {
    if (lakeInSea[i]) { lake[i] = 1; biome[i] = LAKE; }
  }
  fillTinyLandIslands(lake, land, cols, rows, i => {
    const gx = i % cols, gy = Math.floor(i / cols);
    return isCentralContinentIsland(shape, islandX[i], islandY[i], islandAmount,
      shapeNoise(gx * scale * 3, gy * scale * 3), islandThreshold);
  });
  for (const i of landTiles) if (lake[i]) biome[i] = LAKE;

  // ---- The start: grassland or savanna far from the sea, with land, rock and trees round it, lakes and deserts few
  yield 0.38;
  const canStart = (gx, gy) => {
    if (mainland[at(gx, gy)] !== 1) return false;
    if (shape !== 'lake') return true;
    const x = (gx - cx) / rx, y = (gy - cy) / ry;
    return (x / 0.48) ** 2 + (y / 0.52) ** 2 >= 1;
  };
  const start = chooseStart(biome, coast, cols, rows, C, canStart);
  // (on the corner of four tiles, as on a default map: the tiles round it laid out for walking up to it)
  townHall.x = start.gx * TILE_SIZE; townHall.y = start.gy * TILE_SIZE;
  camera.x = townHall.x; camera.y = townHall.y;
  if (!countNear(biome, MOUNTAIN, start, C.startNear, cols, rows)) {
    const a = rand() * Math.PI * 2, d = 12 + rand() * 6;
    const bx = Math.round(start.gx + Math.cos(a) * d), by = Math.round(start.gy + Math.sin(a) * d);
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const gx = bx + dx, gy = by + dy;
        if (gx < 0 || gy < 0 || gx >= cols || gy >= rows || dx * dx + dy * dy > 6 + rand() * 4) continue;
        if (biome[at(gx, gy)] !== SEA && biome[at(gx, gy)] !== LAKE) biome[at(gx, gy)] = MOUNTAIN;
      }
    }
  }

  // Natural mountain tiles are first placed near the start, then moved rather than simply removed when they
  // would stand in the hall's room (as near as the room the other things keep, by the tile's middle).
  for (let gy = 0; gy < rows; gy++) {
    for (let gx = 0; gx < cols; gx++) {
      if (biome[at(gx, gy)] !== MOUNTAIN || Math.hypot(gx + 0.5 - start.gx, gy + 0.5 - start.gy) >= 5) continue;
      biome[at(gx, gy)] = GRASS;
      for (let attempt = 0; attempt < 200; attempt++) {
        const replacementX = Math.floor(rand() * cols);
        const replacementY = Math.floor(rand() * rows);
        const replacement = at(replacementX, replacementY);
        if (replacementX < 3 || replacementY < 3 || replacementX >= cols - 3 || replacementY >= rows - 3 ||
            Math.hypot(replacementX - start.gx, replacementY - start.gy) <= 5 ||
            biome[replacement] === SEA || biome[replacement] === LAKE || biome[replacement] === MOUNTAIN) continue;
        biome[replacement] = MOUNTAIN;
        break;
      }
    }
  }

  if (shape === 'lake') {
    const noRockNearLake = new Uint8Array(n);
    for (const i of landTiles) {
      if (!centralLake[i] || biome[i] !== LAKE) continue;
      const gx = i % cols, gy = Math.floor(i / cols);
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const x = gx + dx, y = gy + dy;
          if (x >= 0 && y >= 0 && x < cols && y < rows) noRockNearLake[at(x, y)] = 1;
        }
      }
    }
    for (const i of landTiles) {
      if (!noRockNearLake[i] || biome[i] !== MOUNTAIN) continue;
      biome[i] = wet[i] <= desertAt ? DESERT : wet[i] >= forestAt ? FOREST : wet[i] <= savannaAt ? SAVANNA : GRASS;
    }
  }

  // ---- The tiles into the world's lists
  yield 0.47;
  game.beachTiles = []; game.savannaTiles = [];
  const tile = (gx, gy) => ({ x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 });
  const sand = new Uint8Array(n);
  const lakeTiles = [], centralLakeTiles = [];
  for (let gy = 0; gy < rows; gy++) {
    for (let gx = 0; gx < cols; gx++) {
      const i = at(gx, gy), b = biome[i], { x, y } = tile(gx, gy);
      if (b === SEA || b === LAKE) {
        const water = { x, y, isOcean: b === SEA, isFishing: false, fishTimer: 0, fishCount: GAME_CONFIG.fishing.fishCapacity, fishRegrowTimer: 0 };
        game.waterTiles.push(water);
        if (b === LAKE) {
          lakeTiles.push(water);
          if (centralLake[i]) centralLakeTiles.push(water);
        }
      }
      else if (b === SAVANNA) {
        game.savannaTiles.push({ x, y });
        if (coast[i] === 1 || (coast[i] === 2 && shapeNoise(gx * 0.3, gy * 0.3) > 0.55)) {
          game.beachTiles.push({ x, y }); sand[i] = 1;
        }
      }
      else if (b === MOUNTAIN) {
        addMapResource('natural_rock', x, y);
        // a mountain where the desert's climate is: the sand goes under it, so it counts as desert too
        if (wet[i] <= desertAt) { game.desertTiles.push({ x, y }); sand[i] = 1; }
        if (coast[i] === 1 || (coast[i] === 2 && shapeNoise(gx * 0.3, gy * 0.3) > 0.55)) {
          game.beachTiles.push({ x, y }); sand[i] = 1;
        }
      } else if (b === DESERT) { game.desertTiles.push({ x, y }); sand[i] = 1; }
      // a beach along the sea: the land touching it, a tile or two deep
      else if (coast[i] === 1 || (coast[i] === 2 && shapeNoise(gx * 0.3, gy * 0.3) > 0.55)) { game.beachTiles.push({ x, y }); sand[i] = 1; }
    }
  }
  if (shape === 'lake') {
    const beach = new Set(game.beachTiles.map(({ x, y }) => `${x},${y}`));
    for (const water of centralLakeTiles) {
      const { gx, gy } = getGridPos(water.x, water.y);
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const ring = Math.max(Math.abs(dx), Math.abs(dy));
          if (!ring || ring > 2) continue;
          const x = gx + dx, y = gy + dy;
          if (x < 0 || y < 0 || x >= cols || y >= rows) continue;
          const i = at(x, y), b = biome[i];
          if (b === SEA || b === LAKE ||
              (ring === 2 && shapeNoise(x * 0.3, y * 0.3) <= 0.55)) continue;
          const { x: px, y: py } = tile(x, y), key = `${px},${py}`;
          if (!beach.has(key)) {
            beach.add(key);
            game.beachTiles.push({ x: px, y: py });
          }
          sand[i] = 1;
        }
      }
    }
  }
  game.desertRegion = null;
  for (const beach of placeLakeBeaches(lakeTiles, (gx, gy) => shapeNoise(gx * 0.3, gy * 0.3) > 0.55, true)) {
    const grid = getGridPos(beach.x, beach.y);
    sand[at(grid.gx, grid.gy)] = 1;
  }
  clearTownHallWater();
  const beachPalmEdges = new Set();
  for (const beach of game.beachTiles) {
    const { gx, gy } = getGridPos(beach.x, beach.y);
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const x = gx + dx, y = gy + dy;
      if (x >= 0 && y >= 0 && x < cols && y < rows) beachPalmEdges.add(at(x, y));
    }
  }

  // ---- What grows on it: each biome's things by their chances (the foot of the mountains its own)
  yield 0.56;
  const hall = { gx: start.gx, gy: start.gy };
  const startHalf = GAME_CONFIG.territory.startTiles / 2;
  const inStartTerritory = (gx, gy) => gx >= hall.gx - startHalf && gx < hall.gx + startHalf &&
    gy >= hall.gy - startHalf && gy < hall.gy + startHalf;
  const nearMountain = (gx, gy) => {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (biome[at(Math.min(cols - 1, Math.max(0, gx + dx)), Math.min(rows - 1, Math.max(0, gy + dy)))] === MOUNTAIN) return true;
    return false;
  };
  const boar = GAME_CONFIG.mapResources.boar;
  for (let gy = 0; gy < rows; gy++) {
    for (let gx = 0; gx < cols; gx++) {
      const i = at(gx, gy), b = biome[i];
      // (nothing within five tiles of the hall: room to walk up to it, as on a default map)
      const desertBeach = b === DESERT && beachPalmEdges.has(i);
      if ((!BIOME_TABLE[b] && !desertBeach) || Math.hypot(gx + 0.5 - hall.gx, gy + 0.5 - hall.gy) < 5) continue;
      // (#326: beaches and the edge of nearby deserts grow palms)
      const table = desertBeach ? C.grow.desertBeach : b !== DESERT && sand[i] ? C.grow.beach :
        (b !== DESERT && nearMountain(gx, gy)) ? C.grow.foothills : C.grow[BIOME_TABLE[b]];
      const entries = Object.entries(table);
      const totalChance = entries.reduce((sum, [, chance]) => sum + chance, 0);
      if (!totalChance) continue;
      const roll = rand();
      // Keep independent chances until they overflow a tile; then choose one by relative weight.
      if (totalChance <= 1 && roll >= totalChance) continue;
      let chosen = totalChance <= 1 ? roll : roll * totalChance;
      const [kind] = entries.find(([, chance]) => (chosen -= chance) < 0) || entries[entries.length - 1];
      const { x, y } = tile(gx, gy);
      if (kind === 'boar') {
        if (!inStartTerritory(gx, gy) || config().guaranteedStartBoars === false) {
          game.boars.push({ x, y, hp: boar.hp, maxHp: boar.hp, priority: 0, wanderTimer: rand() * 4, wanderInterval: 3 + rand() * 3, targetX: x, targetY: y });
        }
      } else if (kind === 'palm') {
        Object.assign(addMapResource('tree', x, y), { palm: true });
      } else addMapResource(kind, x, y);
    }
  }

  // Keep the starting territory at a predictable 3–5 boars unless the generator setting disables them.
  const startBoarCount = config().guaranteedStartBoars === false ? 0 : startingBoarCount();
  const startBoarSpots = [];
  for (let gy = Math.ceil(hall.gy - startHalf); gy < hall.gy + startHalf; gy++) {
    for (let gx = Math.ceil(hall.gx - startHalf); gx < hall.gx + startHalf; gx++) {
      const b = biome[at(gx, gy)];
      if ((b !== GRASS && b !== FOREST && b !== SAVANNA) || Math.hypot(gx + 0.5 - hall.gx, gy + 0.5 - hall.gy) < 5) continue;
      const { x, y } = tile(gx, gy);
      if (isSpawnSpotFree(x, y)) startBoarSpots.push({ x, y });
    }
  }
  for (let i = startBoarSpots.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [startBoarSpots[i], startBoarSpots[j]] = [startBoarSpots[j], startBoarSpots[i]];
  }
  for (const { x, y } of startBoarSpots.slice(0, startBoarCount)) {
    game.boars.push({ x, y, hp: boar.hp, maxHp: boar.hp, priority: 0, wanderTimer: rand() * 4, wanderInterval: 3 + rand() * 3, targetX: x, targetY: y, inBase: true });
  }

  // ---- (#326) round the base, the small things to pick up by hand as many as a default map has: grass, berry
  yield 0.64;
  // bushes, sticks and pebbles near at hand from the start
  const taken = new Set([...game.trees, ...game.boulders, ...game.naturalRocks, ...game.grassList, ...game.berryBushes, ...game.sticks, ...game.pebbles, ...game.cacti].map(o => `${o.x},${o.y}`));
  for (const [kind, count] of Object.entries(C.nearBase)) {
    for (let k = 0, tries = 0; k < count && tries < count * 20; tries++) {
      const gx = hall.gx + Math.round((rand() - 0.5) * 2 * C.nearBaseTiles), gy = hall.gy + Math.round((rand() - 0.5) * 2 * C.nearBaseTiles);
      if (gx < 0 || gy < 0 || gx >= cols || gy >= rows || Math.hypot(gx + 0.5 - hall.gx, gy + 0.5 - hall.gy) < 5) continue;
      const b = biome[at(gx, gy)], { x, y } = tile(gx, gy);
      if ((b !== GRASS && b !== FOREST && b !== SAVANNA && !(b === DESERT && kind === 'pebble')) || sand[at(gx, gy)] && kind !== 'pebble' || taken.has(`${x},${y}`) || !isSpawnSpotFree(x, y)) continue;
      taken.add(`${x},${y}`); addMapResource(kind, x, y); k++;
    }
  }

  // ---- Forests (where trees grow back, see spawnForestAware): the middle of the forest in each patch of it
  yield 0.73;
  game.forests = [];
  const cell = 12;
  for (let y0 = 0; y0 < rows; y0 += cell) {
    for (let x0 = 0; x0 < cols; x0 += cell) {
      let count = 0, sx = 0, sy = 0;
      for (let gy = y0; gy < Math.min(rows, y0 + cell); gy++) for (let gx = x0; gx < Math.min(cols, x0 + cell); gx++) if (biome[at(gx, gy)] === FOREST) { count++; sx += gx; sy += gy; }
      if (count < cell * cell * 0.25) continue;
      const { x, y } = tile(Math.round(sx / count), Math.round(sy / count));
      game.forests.push({ x, y, lobes: makeForestLobes(x, y) });
    }
  }

  // ---- Ore in the mountains: the first of each kind near the start
  yield 0.82;
  clearTownHallWater();
  for (const kind of Object.keys(ORE_KINDS)) {
    const spawnerCount = getOreSpawnerCount(kind);
    if (spawnerCount > 0) placeOreSpawners(kind, spawnerCount, { x: townHall.x, y: townHall.y, r: C.startNear * TILE_SIZE });
    yield 0.85;
  }
  game.naturalRocks = game.naturalRocks.filter(rock => {
    if (rock.oreSpawner) return true;
    const grid = getGridPos(rock.x, rock.y);
    return !touchesWaterCorner(grid.gx, grid.gy);
  });
  resetTileIndex();
  placeAppleTrees();
  markDesertUnderRocks(); // (rock and ore standing in the desert: sand under them, and the tile counts as desert)
}

// How many tiles of a biome within r tiles of the spot
function countNear(biome, kind, spot, r, cols, rows) {
  let count = 0;
  for (let gy = Math.max(0, spot.gy - r); gy <= Math.min(rows - 1, spot.gy + r); gy++) {
    for (let gx = Math.max(0, spot.gx - r); gx <= Math.min(cols - 1, spot.gx + r); gx++) if (biome[gy * cols + gx] === kind) count++;
  }
  return count;
}

// The best of some grassland and savanna tiles far from the sea: most land round it in a default map's square, some forest
// and rock near, few lakes and little desert
/** @param {(gx: number, gy: number) => boolean} [canStart] */
function chooseStart(biome, coast, cols, rows, C, canStart = () => true) {
  const half = GAME_CONFIG.territory.startTiles / 2;
  let best = null, bestScore = -Infinity;

  for (let attempt = 0; attempt < 400; attempt++) {
    const gx = Math.floor(half + rand() * (cols - 2 * half));
    const gy = Math.floor(half + rand() * (rows - 2 * half));
    const i = gy * cols + gx;

    if (!canStart(gx, gy) || (biome[i] !== GRASS && biome[i] !== SAVANNA) || coast[i] < Math.min(C.startCoast, 6)) continue;

    let landTiles = 0, forest = 0, rock = 0, lake = 0, desert = 0, total = 0;

    for (let y = gy - half; y < gy + half; y += 2) {
      for (let x = gx - half; x < gx + half; x += 2) {
        total++;
        const b = biome[y * cols + x];
        if (b !== SEA) landTiles++;
        if (b === FOREST) forest++;
        else if (b === MOUNTAIN) rock++;
        else if (b === LAKE) lake++;
        else if (b === DESERT) desert++;
      }
    }

    const score = landTiles / total * 3 +
      Math.min(forest / total, 0.25) * 4 +
      Math.min(rock / total, 0.06) * 10 -
      Math.max(0, rock / total - 0.1) * 8 +
      Math.min(lake, 3) * 0.1 -
      desert / total * 2 +
      Math.min(coast[i], C.startCoast) / C.startCoast;

    if (score > bestScore) {
      bestScore = score;
      best = { gx, gy };
    }
  }

  if (best) return best;

  // Fallback: find the nearest grassland tile.
  let fallback = null, nearest = Infinity;
  const centerX = Math.floor(cols / 2);
  const centerY = Math.floor(rows / 2);

  for (let gy = 0; gy < rows; gy++) {
    for (let gx = 0; gx < cols; gx++) {
      if (!canStart(gx, gy) || (biome[gy * cols + gx] !== GRASS && biome[gy * cols + gx] !== SAVANNA)) continue;

      const distance = (gx - centerX) ** 2 + (gy - centerY) ** 2;
      if (distance < nearest) {
        nearest = distance;
        fallback = { gx, gy };
      }
    }
  }

  return fallback || { gx: centerX, gy: centerY };
}
