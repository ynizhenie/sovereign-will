import { DEFAULT_CONTINENT_SHAPE, TILE_SIZE, centralLakeIslandThresholdForSeed, continentBayAnglesForSeed, continentShapeCountForSeed, continentShapeElevation, createWorldSeed, isCentralContinentIsland, isCentralContinentLake, isContinentShape, reachableLandFromMainland, removeIsolatedLandCells } from '../../engine/world/index.js';
import { getPlagueMapSettings } from '../plague/index.js';
import { createMountainMask, createPlagueEdgeEntrances, createPlagueEnemyRoute, createPlagueReachableGrid, createPlagueRouteCorridor, findPlaguePathTarget, hasReachablePlagueEdge } from '../../domains/world/index.js';

const SIZE = 192;
const DIRECTIONS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const GRASS_SHADES = ['#2d4a22', '#2f4d25', '#2a4620', '#31501f', '#294419', '#2e4b28'];
const hexColor = color => [1, 3, 5].map(start => parseInt(color.slice(start, start + 2), 16));
const DESERT_ROCK = '#b38d5a';
const DESERT_ROCK_RGB = hexColor(DESERT_ROCK);

function seedHash(seed) {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash;
}

function randomValue(seed, x, y) {
  let value = seed ^ Math.imul(x, 0x9e3779b1) ^ Math.imul(y, 0x85ebca6b);
  value = Math.imul(value ^ (value >>> 16), 0x7feb352d);
  value = Math.imul(value ^ (value >>> 15), 0x846ca68b);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296;
}

function palette(seed, x, y, land, shore, lake, biome) {
  const shade = 0.91 + randomValue(seed, x, y) * 0.16;
  let color;
  if (lake) color = [30, 67, 91];
  else if (!land) color = [30, 67, 91];
  else if (biome === 'desert-mountain') color = DESERT_ROCK_RGB;
  else if (biome === 'mountain') color = [119, 128, 119];
  else if (shore) color = [190, 166, 110];
  else if (biome === 'forest') color = [54, 105, 61];
  else if (biome === 'desert') color = [174, 151, 92];
  else if (biome === 'savanna') color = [110, 135, 76];
  else color = [83, 125, 68];
  return color.map(channel => Math.round(channel * shade));
}

function makeNoise(random) {
  const perm = new Uint8Array(512), values = new Float32Array(256);
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  for (let i = 0; i < 256; i++) values[i] = random();
  const at = (x, y) => values[perm[(x & 255) + perm[y & 255]]];
  const smooth = t => t * t * (3 - 2 * t);
  const noise = (x, y) => {
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = smooth(x - x0), fy = smooth(y - y0);
    const a = at(x0, y0), b = at(x0 + 1, y0), c = at(x0, y0 + 1), d = at(x0 + 1, y0 + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
  return (x, y) => {
    let sum = 0, amp = 1, norm = 0, frequency = 1;
    for (let octave = 0; octave < 4; octave++) {
      sum += noise(x * frequency + octave * 17.3, y * frequency + octave * 31.7) * amp;
      norm += amp; amp *= 0.5; frequency *= 2;
    }
    return sum / norm;
  };
}

function mapDimensions() {
  const active = document.querySelector('#main-menu .main-menu-content[data-screen]:not([hidden])');
  let mode = active?.dataset.screen || 'endless';
  if (mode === 'generator') mode = active?.querySelector('[data-back-to]')?.dataset.backTo || 'endless';
  if (mode === 'plague') return { cols: 40, rows: 40 };
  const customSize = mode === 'editor'
    ? document.querySelector('[data-editor-size="custom"].active')
    : document.querySelector('[data-map-size="custom"].active');
  if (customSize) {
    const widthId = mode === 'editor' ? 'editor-map-cols' : 'map-cols';
    const heightId = mode === 'editor' ? 'editor-map-rows' : 'map-rows';
    const clean = value => {
      const number = Math.round(Number(value));
      return Number.isFinite(number) ? Math.max(96, Math.min(512, number)) : 192;
    };
    return {
      cols: clean(document.getElementById(widthId).value),
      rows: clean(document.getElementById(heightId).value)
    };
  }
  const selectedSize = mode === 'editor'
    ? document.querySelector('[data-editor-size].active')?.dataset.editorSize
    : document.querySelector('[data-map-size].active')?.dataset.mapSize;
  const size = [128, 192, 256].includes(Number(selectedSize)) ? Number(selectedSize) : 192;
  return { cols: size, rows: size };
}

function drawPlaguePreview(canvas, seedText) {
  const cols = 40, rows = 40, settings = getPlagueMapSettings();
  const seed = seedHash(seedText), random = createWorldSeed(seedText).random;
  const terrain = new Uint8Array(cols * rows);
  const count = key => {
    const range = settings[key];
    return range.min + Math.floor(random() * (range.max - range.min + 1));
  };
  const blobs = (key, widthKey, heightKey, kind, biomeKey) => {
    const target = Math.round(cols * rows * settings.biomes[biomeKey]);
    if (!target) return;
    const minArea = Math.max(1, settings[widthKey].min * settings[heightKey].min * 0.5);
    const attempts = Math.min(100, Math.max(count(key), Math.ceil(target / minArea)));
    let placed = 0;
    for (let n = 0; n < attempts && placed < target; n++) {
      const rx = Math.max(1, count(widthKey)), ry = Math.max(1, count(heightKey));
      const cx = 2 + random() * (cols - 4), cy = 2 + random() * (rows - 4);
      const left = Math.max(1, Math.floor(cx - rx - 1)), right = Math.min(cols - 2, Math.ceil(cx + rx + 1));
      const top = Math.max(1, Math.floor(cy - ry - 1)), bottom = Math.min(rows - 2, Math.ceil(cy + ry + 1));
      for (let gy = top; gy <= bottom && placed < target; gy++) for (let gx = left; gx <= right && placed < target; gx++) {
        const index = gy * cols + gx;
        if (kind === 2 && terrain[index] === 6) {
          terrain[index] = 7;
          placed++;
          continue;
        }
        if (terrain[index] !== 0) continue;
        const distance = Math.hypot((gx - cx) / rx, (gy - cy) / ry);
        const edge = 0.78 + randomValue(seed, gx, gy) * 0.36;
        if (distance <= edge) { terrain[index] = kind; placed++; }
      }
    }
  };
  const mountainTarget = Math.floor(cols * rows * settings.biomes.mountains);
  const mountainEligible = new Uint8Array(cols * rows);
  for (let gy = 0; gy < rows; gy++) {
    for (let gx = 0; gx < cols; gx++) {
      const index = gy * cols + gx;
      if (terrain[index] !== 0 || Math.abs(gx - cols / 2) <= 2 && Math.abs(gy - rows / 2) <= 2) continue;
      mountainEligible[index] = 1;
    }
  }
  const mountainMask = createMountainMask(
    cols, rows, mountainTarget, mountainEligible, createWorldSeed(`${seedText}:plague-mountains`).random
  );
  for (let index = 0; index < mountainMask.length; index++) if (mountainMask[index]) terrain[index] = 6;
  blobs('lakes', 'lakeWidth', 'lakeHeight', 1, 'lakes');
  blobs('deserts', 'desertRadiusX', 'desertRadiusY', 2, 'desert');
  blobs('savannas', 'savannaRadiusX', 'savannaRadiusY', 3, 'savanna');
  const forestTarget = Math.round(cols * rows * settings.biomes.forest);
  const forestAttempts = Math.min(100, Math.max(count('forests'), Math.ceil(forestTarget / 12)));
  let forestPlaced = 0;
  for (let n = 0; n < forestAttempts && forestPlaced < forestTarget; n++) {
    const cx = 2 + random() * (cols - 4), cy = 2 + random() * (rows - 4);
    const radius = 2 + Math.min(3, count('forestTrees') / 8);
    for (let gy = Math.max(1, Math.floor(cy - radius)); gy <= Math.min(rows - 2, Math.ceil(cy + radius)) && forestPlaced < forestTarget; gy++) {
      for (let gx = Math.max(1, Math.floor(cx - radius)); gx <= Math.min(cols - 2, Math.ceil(cx + radius)) && forestPlaced < forestTarget; gx++) {
        const index = gy * cols + gx;
        if (terrain[index] === 0 && Math.hypot(gx - cx, gy - cy) <= radius) { terrain[index] = 4; forestPlaced++; }
      }
    }
  }

  const dominantBiome = Object.entries(settings.biomes).find(([biome, share]) =>
    biome !== 'grassland' && settings.biomes.grassland <= 1e-8 && share >= 1 - 1e-8);
  const dominantKind = {
    mountains: 6, desert: 2, savanna: 3, forest: 4, lakes: 1
  }[dominantBiome?.[0]];
  if (dominantKind !== undefined) {
    for (let gy = 0; gy < rows; gy++) for (let gx = 0; gx < cols; gx++) {
      const index = gy * cols + gx;
      if (terrain[index] !== 0 ||
          dominantKind === 6 && Math.abs(gx - cols / 2) <= 2 && Math.abs(gy - rows / 2) <= 2) continue;
      terrain[index] = dominantKind;
    }
  }

  const isBlocked = (gx, gy) => terrain[gy * cols + gx] === 1 ||
    terrain[gy * cols + gx] === 6 || terrain[gy * cols + gx] === 7;
  const hallX = Math.floor(cols / 2), hallY = Math.floor(rows / 2);
  let reachable = createPlagueReachableGrid(cols, rows, isBlocked, hallX, hallY);
  if (!hasReachablePlagueEdge(reachable, cols, rows)) {
    const pathRandom = createWorldSeed(`${seedText}:plague-paths`).random;
    const entries = createPlagueEdgeEntrances(cols, rows, pathRandom);
    for (const entry of entries) {
      if (reachable[entry.gy * cols + entry.gx]) continue;
      const target = findPlaguePathTarget(entry, reachable, cols, rows, hallX, hallY);
      if (!target) continue;
      const route = createPlagueEnemyRoute(entry, target, cols, rows, pathRandom);
      const corridor = createPlagueRouteCorridor(route, cols, rows, pathRandom);
      for (const index of corridor) if (terrain[index] === 1 || terrain[index] === 6 || terrain[index] === 7) terrain[index] = 0;
      reachable = createPlagueReachableGrid(cols, rows, isBlocked, hallX, hallY);
    }
  }

  const colors = {
    0: [83, 125, 68], 1: [30, 67, 91], 2: [174, 151, 92],
    3: [110, 135, 76], 4: [54, 105, 61], 5: [190, 166, 110], 6: [115, 113, 109],
    7: [179, 141, 90]
  };
  const context = canvas.getContext('2d');
  if (!context) return;
  if (canvas.width !== SIZE) canvas.width = SIZE;
  if (canvas.height !== SIZE) canvas.height = SIZE;
  const image = context.createImageData(SIZE, SIZE);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const gx = Math.floor(x * cols / SIZE), gy = Math.floor(y * rows / SIZE), index = gy * cols + gx;
    const kind = terrain[index];
    const shore = kind !== 1 && DIRECTIONS.some(([dx, dy]) =>
      gx + dx >= 0 && gy + dy >= 0 && gx + dx < cols && gy + dy < rows &&
      terrain[(gy + dy) * cols + gx + dx] === 1);
    const color = kind === 6 || kind === 7 ? colors[kind] : colors[shore ? 5 : kind] || colors[0];
    const shade = 0.91 + randomValue(seed, x, y) * 0.16, pixel = (y * SIZE + x) * 4;
    image.data[pixel] = Math.round(color[0] * shade);
    image.data[pixel + 1] = Math.round(color[1] * shade);
    image.data[pixel + 2] = Math.round(color[2] * shade);
    image.data[pixel + 3] = 255;
  }
  context.putImageData(image, 0, 0);
  canvas.dataset.previewKind = 'plague';
  canvas.dataset.seed = seedText;
  canvas.dataset.cols = String(cols);
  canvas.dataset.rows = String(rows);
}

function smoothLand(land, elevation) {
  const was = land.slice();
  for (let y = 1; y < SIZE - 1; y++) {
    for (let x = 1; x < SIZE - 1; x++) {
      let count = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) count += was[(y + dy) * SIZE + x + dx];
      const i = y * SIZE + x;
      land[i] = count >= 5 && elevation[i] > -1 ? 1 : 0;
    }
  }
}

function removeSmallBlobs(land, cols, rows, shape, islandAmount, islandMask) {
  const visited = new Uint8Array(land.length), queue = new Int32Array(land.length), blobs = [];
  for (let start = 0; start < land.length; start++) {
    if (!land[start] || visited[start]) continue;
    let head = 0, tail = 0;
    queue[tail++] = start; visited[start] = 1;
    while (head < tail) {
      const i = queue[head++], x = i % SIZE, y = Math.floor(i / SIZE);
      for (const [dx, dy] of DIRECTIONS) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= SIZE || ny >= SIZE) continue;
        const next = ny * SIZE + nx;
        if (land[next] && !visited[next]) { visited[next] = 1; queue[tail++] = next; }
      }
    }
    blobs.push(queue.slice(0, tail));
  }
  if (!blobs.length) return new Uint8Array(land.length);
  const mainBlob = blobs.reduce((largest, blob) => blob.length > largest.length ? blob : largest, blobs[0]);
  const mainLand = new Uint8Array(land.length);
  for (const i of mainBlob) mainLand[i] = 1;
  const largest = mainBlob.length;
  const minimumTiles = islandAmount > 0 ? Math.max(30, Math.round(110 - islandAmount * 80)) : 30;
  const minimum = Math.max(1, Math.round(minimumTiles * SIZE * SIZE / (cols * rows)));
  for (const blob of blobs) {
    if (blob !== mainBlob && !blob.some(i => islandMask[i]) &&
        ((shape === 'archipelago' && islandAmount === 0) || blob.length < minimum)) {
      for (const i of blob) land[i] = 0;
    }
  }
  return mainLand;
}

function smoothLakeMask(lake, allowed) {
  const was = lake.slice();
  for (let y = 1; y < SIZE - 1; y++) {
    for (let x = 1; x < SIZE - 1; x++) {
      let count = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) count += was[(y + dy) * SIZE + x + dx];
      const i = y * SIZE + x;
      lake[i] = count >= 5 && allowed(i) ? 1 : 0;
    }
  }
}

function removeTinyLakeBlobs(lake, minSize) {
  const seen = new Uint8Array(lake.length), queue = new Int32Array(lake.length);
  for (let start = 0; start < lake.length; start++) {
    if (!lake[start] || seen[start]) continue;
    let head = 0, tail = 0;
    queue[tail++] = start;
    seen[start] = 1;
    while (head < tail) {
      const i = queue[head++], x = i % SIZE, y = Math.floor(i / SIZE);
      for (const [dx, dy] of DIRECTIONS) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= SIZE || ny >= SIZE) continue;
        const next = ny * SIZE + nx;
        if (lake[next] && !seen[next]) { seen[next] = 1; queue[tail++] = next; }
      }
    }
    if (tail < minSize) for (let i = 0; i < tail; i++) lake[queue[i]] = 0;
  }
}

function fillTinyLandIslands(lake, land, preserve = () => false) {
  const nonLakeLand = new Uint8Array(land.length);
  for (let i = 0; i < land.length; i++) if (land[i] && !lake[i]) nonLakeLand[i] = 1;
  const seen = new Uint8Array(land.length), queue = new Int32Array(land.length);
  for (let start = 0; start < nonLakeLand.length; start++) {
    if (!nonLakeLand[start] || seen[start]) continue;
    let head = 0, tail = 0, enclosed = true;
    queue[tail++] = start;
    seen[start] = 1;
    while (head < tail) {
      const i = queue[head++], x = i % SIZE, y = Math.floor(i / SIZE);
      for (const [dx, dy] of DIRECTIONS) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= SIZE || ny >= SIZE) { enclosed = false; continue; }
        const next = ny * SIZE + nx;
        if (nonLakeLand[next]) {
          if (!seen[next]) { seen[next] = 1; queue[tail++] = next; }
        } else if (!lake[next]) enclosed = false;
      }
    }
    if (enclosed && tail <= 3 && !queue.subarray(0, tail).some(preserve)) {
      for (let i = 0; i < tail; i++) lake[queue[i]] = 1;
    }
  }
}

function distanceFromSea(land) {
  const distance = new Int16Array(land.length).fill(-1), queue = new Int32Array(land.length);
  let tail = 0;
  for (let i = 0; i < land.length; i++) {
    if (land[i]) continue;
    distance[i] = 0;
    queue[tail++] = i;
  }
  for (let head = 0; head < tail; head++) {
    const i = queue[head], x = i % SIZE, y = Math.floor(i / SIZE);
    for (const [dx, dy] of DIRECTIONS) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= SIZE || ny >= SIZE) continue;
      const next = ny * SIZE + nx;
      if (distance[next] !== -1) continue;
      distance[next] = distance[i] + 1;
      queue[tail++] = next;
    }
  }
  return distance;
}

function quantile(values, share) {
  if (!values.length) return 0;
  values.sort((a, b) => a - b);
  return values[Math.min(values.length - 1, Math.max(0, Math.floor(share * values.length)))];
}

function tileVariantHash(gx, gy) {
  let hash = Math.imul(gx, 374761393) + Math.imul(gy, 668265263);
  hash = Math.imul(hash ^ (hash >>> 13), 1274126177);
  return (hash ^ (hash >>> 16)) >>> 0;
}

function worldPreviewViewport(cols, rows, width, height, padding = 0) {
  const scale = Math.min((width - 1 - padding * 2) / Math.max(1, cols - 1),
    (height - 1 - padding * 2) / Math.max(1, rows - 1));
  const mapWidth = (cols - 1) * scale, mapHeight = (rows - 1) * scale;
  return {
    scale, mapWidth, mapHeight,
    left: (width - mapWidth) / 2,
    top: (height - mapHeight) / 2
  };
}

function removeIsolatedPreviewLandCells(land, cols, rows, viewport) {
  const mapLand = new Uint8Array(cols * rows);
  for (let gy = 0; gy < rows; gy++) {
    const py = Math.floor(viewport.top + gy * viewport.scale);
    for (let gx = 0; gx < cols; gx++) {
      const px = Math.floor(viewport.left + gx * viewport.scale);
      mapLand[gy * cols + gx] = land[py * SIZE + px];
    }
  }
  const original = mapLand.slice();
  removeIsolatedLandCells(mapLand, cols, rows);
  const removed = new Uint8Array(mapLand.length);
  for (let i = 0; i < mapLand.length; i++) removed[i] = original[i] && !mapLand[i] ? 1 : 0;
  if (!removed.some(Boolean)) return;
  for (let y = 0; y < SIZE; y++) {
    const gy = Math.floor((y + 0.5 - viewport.top) / viewport.scale);
    if (gy < 0 || gy >= rows) continue;
    for (let x = 0; x < SIZE; x++) {
      const gx = Math.floor((x + 0.5 - viewport.left) / viewport.scale);
      if (gx >= 0 && gx < cols && removed[gy * cols + gx]) land[y * SIZE + x] = 0;
    }
  }
}

function drawEmptyEditorPreview(canvas, cols, rows) {
  const context = canvas.getContext('2d');
  if (!context) return;
  const image = context.createImageData(SIZE, SIZE);
  const colors = GRASS_SHADES.map(hexColor);
  const viewport = worldPreviewViewport(cols, rows, SIZE, SIZE, 4);
  for (let y = 0; y < SIZE; y++) {
    const py = y + 0.5, gy = Math.floor((py - viewport.top) / viewport.scale);
    for (let x = 0; x < SIZE; x++) {
      const px = x + 0.5, gx = Math.floor((px - viewport.left) / viewport.scale);
      const inside = px >= viewport.left && py >= viewport.top && px <= viewport.left + viewport.mapWidth &&
        py <= viewport.top + viewport.mapHeight && gx >= 0 && gy >= 0 && gx < cols && gy < rows;
      const color = inside ? colors[tileVariantHash(gx, gy) % colors.length] : [0, 0, 0];
      const pixel = (y * SIZE + x) * 4;
      image.data[pixel] = color[0];
      image.data[pixel + 1] = color[1];
      image.data[pixel + 2] = color[2];
      image.data[pixel + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  canvas.dataset.previewKind = 'empty-editor';
  canvas.dataset.cols = String(cols);
  canvas.dataset.rows = String(rows);
}

function drawSavedMapPreview(canvas, map) {
  const context = canvas.getContext('2d');
  if (!context) return;
  const cols = Number.isInteger(map.cols) && map.cols > 0 ? map.cols : 128;
  const rows = Number.isInteger(map.rows) && map.rows > 0 ? map.rows : 128;
  const seed = seedHash(String(map.name || 'saved-map'));
  const pad = 4, scale = Math.min((canvas.width - pad * 2) / cols, (canvas.height - pad * 2) / rows);
  const mapWidth = cols * scale, mapHeight = rows * scale;
  const left = (canvas.width - mapWidth) / 2, top = (canvas.height - mapHeight) / 2;
  const terrain = new Uint8Array(cols * rows);
  const setTile = (gx, gy, type) => {
    if (Number.isInteger(gx) && Number.isInteger(gy) && gx >= 0 && gy >= 0 && gx < cols && gy < rows)
      terrain[gy * cols + gx] = type;
  };
  const setPoints = (points, type) => {
    if (!Array.isArray(points)) return;
    for (const point of points) if (Array.isArray(point)) setTile(point[0], point[1], type);
  };
  const setRuns = (runs, type) => {
    if (!Array.isArray(runs)) return;
    for (const run of runs) {
      if (!Array.isArray(run) || run.length !== 3) continue;
      const [gy, gx, count] = run;
      if (!Number.isInteger(gy) || !Number.isInteger(gx) || !Number.isInteger(count) || count <= 0 ||
          gy < 0 || gy >= rows || gx >= cols || gx + count <= 0) continue;
      for (let x = Math.max(0, gx); x < Math.min(cols, gx + count); x++) setTile(x, gy, type);
    }
  };
  const setTerrain = (runs, points, type) => {
    if (Array.isArray(runs) && runs.length) setRuns(runs, type);
    else setPoints(points, type);
  };
  setTerrain(map.beachRuns, map.beaches, 4);
  setTerrain(map.savannaRuns, map.savanna, 3);
  setTerrain(map.sandRuns, map.sand, 2);
  setTerrain(map.waterRuns, map.water, 1);

  const image = context.createImageData(canvas.width, canvas.height);
  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      const px = x + 0.5, py = y + 0.5;
      const gx = Math.floor((px - left) / scale), gy = Math.floor((py - top) / scale);
      const inside = px >= left && py >= top && gx >= 0 && gy >= 0 && gx < cols && gy < rows;
      const tile = inside ? terrain[gy * cols + gx] : 0;
      const biome = tile === 2 ? 'desert' : tile === 3 ? 'savanna' : 'grass';
      const color = inside ? palette(seed, x, y, tile !== 1, tile === 4, false, biome) : [0, 0, 0];
      const pixel = (y * canvas.width + x) * 4;
      image.data[pixel] = color[0];
      image.data[pixel + 1] = color[1];
      image.data[pixel + 2] = color[2];
      image.data[pixel + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);

  const point = (gx, gy, color) => {
    if (!Number.isFinite(gx) || !Number.isFinite(gy)) return;
    const x = left + (gx + 0.5) * scale, y = top + (gy + 0.5) * scale;
    context.fillStyle = color;
    context.fillRect(Math.round(x) - 1, Math.round(y) - 1, 3, 3);
  };
  const points = (list, color) => {
    if (!Array.isArray(list)) return;
    for (const entry of list) if (Array.isArray(entry)) point(Number(entry[0]), Number(entry[1]), color);
  };
  const resources = map.resources && typeof map.resources === 'object' ? map.resources : {};
  for (const [kind, tiles] of Object.entries(resources)) {
    const color = kind.includes('tree') || kind === 'berryBush' ? '#5d9b4a' :
      kind.includes('rock') || kind.includes('ore') ? '#b5b7a9' : '#cbb26f';
    if (kind === 'natural_rock' && Array.isArray(tiles)) {
      for (const entry of tiles) {
        if (!Array.isArray(entry)) continue;
        const [gx, gy] = entry.map(Number);
        const terrainKind = Number.isInteger(gx) && Number.isInteger(gy) &&
          gx >= 0 && gy >= 0 && gx < cols && gy < rows ? terrain[gy * cols + gx] : 0;
        point(gx, gy, terrainKind === 2 || terrainKind === 4 ? DESERT_ROCK : color);
      }
    } else {
      points(tiles, color);
    }
  }
  points(map.apples, '#9ccf57');
  points(Array.isArray(map.spawners) ? map.spawners.map(entry => Array.isArray(entry) ? entry.slice(0, 2) : []) : [], '#e4bb63');
  points(map.boars, '#d4c098');
  points(Array.isArray(map.buildings) ? map.buildings.map(entry => Array.isArray(entry) ? entry.slice(1) : []) : [], '#e7d29a');
  points(map.outposts, '#f0443e');
  points(map.ruins, '#ffe04a');
  if (Array.isArray(map.hall) && map.hall.length === 2)
    point(Math.floor(Number(map.hall[0]) / TILE_SIZE), Math.floor(Number(map.hall[1]) / TILE_SIZE), '#f4e3b0');
  canvas.dataset.previewKind = 'saved-map';
  canvas.dataset.cols = String(cols);
  canvas.dataset.rows = String(rows);
}

export function renderWorldPreviews(seedText, requestedShape, continent = {}) {
  const shape = isContinentShape(requestedShape) ? requestedShape : DEFAULT_CONTINENT_SHAPE;
  const canvases = [...document.querySelectorAll('[data-world-preview]')]
    .filter(element => !element.hidden && !element.closest('[data-screen]')?.hidden);
  if (!canvases.length) return;

  const active = document.querySelector('#main-menu .main-menu-content[data-screen]:not([hidden])');
  let mode = active?.dataset.screen || 'endless';
  if (mode === 'generator') mode = active?.querySelector('[data-back-to]')?.dataset.backTo || 'endless';
  const { cols, rows } = mapDimensions();
  const emptyEditor = mode === 'editor' && document.querySelector('[data-editor-generate="off"]')?.classList.contains('active');
  if (emptyEditor) {
    canvases.forEach(element => {
      const canvas = /** @type {HTMLCanvasElement} */ (element);
      if (canvas.width !== SIZE) canvas.width = SIZE;
      if (canvas.height !== SIZE) canvas.height = SIZE;
      drawEmptyEditorPreview(canvas, cols, rows);
    });
    return;
  }

  const seedTextValue = String(seedText || 'default-world-seed');
  if (mode === 'plague') {
    canvases.forEach(element => drawPlaguePreview(/** @type {HTMLCanvasElement} */ (element), seedTextValue));
    return;
  }
  const seed = seedHash(seedTextValue);
  const shapeCount = continentShapeCountForSeed(shape, seedTextValue);
  const bayAngles = shape === 'bays' ? continentBayAnglesForSeed(seedTextValue) : null;
  const random = createWorldSeed(seedTextValue).random;
  const shapeNoise = makeNoise(random), warpNoise = makeNoise(random);
  const heightNoise = makeNoise(random), wetNoise = makeNoise(random), hollowNoise = makeNoise(random);
  const side = Math.min(cols, rows), scale = 6 / side;
  const viewport = worldPreviewViewport(cols, rows, SIZE, SIZE);
  const cx = cols * (0.5 + (random() - 0.5) * 0.08), cy = rows * (0.5 + (random() - 0.5) * 0.08);
  const turn = random() * Math.PI, rx = cols * (0.41 + random() * 0.05), ry = rows * (0.35 + random() * 0.07);
  const marginValue = Number(continent.margin);
  const marginShare = Number.isFinite(marginValue) ? Math.max(0, Math.min(0.3, marginValue)) : 0.07;
  const islandValue = Number(continent.islands);
  const islandAmount = Number.isFinite(islandValue) ? Math.max(0, Math.min(1, islandValue)) : 0;
  const islandThreshold = centralLakeIslandThresholdForSeed(seedTextValue);
  const marginTiles = Math.max(5, Math.round(side * marginShare));
  const cos = Math.cos(turn), sin = Math.sin(turn);
  const land = new Uint8Array(SIZE * SIZE), lake = new Uint8Array(SIZE * SIZE), elevation = new Float32Array(SIZE * SIZE);
  const islandMask = new Uint8Array(SIZE * SIZE), islandX = new Float32Array(SIZE * SIZE), islandY = new Float32Array(SIZE * SIZE);
  const height = new Float32Array(SIZE * SIZE), wetness = new Float32Array(SIZE * SIZE), hollow = new Float32Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const i = y * SIZE + x;
      const px = x + 0.5, py = y + 0.5;
      const inside = px >= viewport.left && py >= viewport.top &&
        px <= viewport.left + viewport.mapWidth && py <= viewport.top + viewport.mapHeight;
      if (!inside) { elevation[i] = -1; continue; }
      const gx = (px - viewport.left) / viewport.scale, gy = (py - viewport.top) / viewport.scale;
      const wx = gx + (warpNoise(gx * scale * 1.5, gy * scale * 1.5) - 0.5) * cols * 0.14;
      const wy = gy + (warpNoise(gx * scale * 1.5 + 50, gy * scale * 1.5 + 50) - 0.5) * rows * 0.14;
      const dx = wx - cx, dy = wy - cy;
      const u = (dx * cos + dy * sin) / rx, v = (-dx * sin + dy * cos) / ry;
      let value = continentShapeElevation(shape, u, v, shapeNoise(gx * scale, gy * scale), shapeCount ?? undefined, bayAngles, islandAmount);
      const fromEdge = Math.min(gx, gy, cols - 1 - gx, rows - 1 - gy);
      if (fromEdge < marginTiles) value = -1;
      else value -= Math.max(0, (marginTiles * 2 - fromEdge) / (marginTiles * 2)) * 0.7;
      islandX[i] = shape === 'crescent' ? u : (gx - cx) / rx;
      islandY[i] = shape === 'crescent' ? v : (gy - cy) / ry;
      const islandNoise = shapeNoise(gx * scale * 3, gy * scale * 3);
      if (fromEdge >= marginTiles &&
          isCentralContinentIsland(shape, islandX[i], islandY[i], islandAmount, islandNoise, islandThreshold)) {
        value = Math.max(value, 0.09);
        islandMask[i] = 1;
      }
      elevation[i] = value;
      height[i] = value * 0.25 + heightNoise(gx * scale * 2.6, gy * scale * 2.6) +
        (heightNoise(gx * scale * 9, gy * scale * 9) - 0.5) * 0.15;
      wetness[i] = wetNoise(gx * scale * 1.3, gy * scale * 1.3);
      hollow[i] = hollowNoise(gx * scale * 3, gy * scale * 3) * (1 - Math.min(1, height[i]));
      if (value > 0.08) land[i] = 1;
    }
  }
  smoothLand(land, elevation);
  for (let i = 0; i < land.length; i++) if (islandMask[i]) land[i] = 1;
  if (continent.removeIsolatedLandCells !== false) {
    removeIsolatedLandCells(land, SIZE, SIZE);
    removeIsolatedPreviewLandCells(land, cols, rows, viewport);
  }
  const mainland = removeSmallBlobs(land, cols, rows, shape, islandAmount, islandMask);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const i = y * SIZE + x;
      const px = x + 0.5, py = y + 0.5;
      if (!land[i] || px < viewport.left || py < viewport.top ||
          px > viewport.left + viewport.mapWidth || py > viewport.top + viewport.mapHeight) continue;
      const gx = (px - viewport.left) / viewport.scale, gy = (py - viewport.top) / viewport.scale;
      const lakeNoise = shapeNoise(gx * scale * 3, gy * scale * 3);
      lake[i] = isCentralContinentLake(shape, islandX[i], islandY[i], lakeNoise, islandAmount, islandThreshold) ? 1 : 0;
    }
  }
  const oceanCoast = distanceFromSea(land);
  const continentLand = land.slice();
  if (shape === 'lake') {
    const lakeInterior = new Uint8Array(land.length), walkable = new Uint8Array(land.length);
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      const px = x + 0.5, py = y + 0.5;
      if (px < viewport.left || py < viewport.top || px > viewport.left + viewport.mapWidth ||
          py > viewport.top + viewport.mapHeight) continue;
      const gx = (px - viewport.left) / viewport.scale, gy = (py - viewport.top) / viewport.scale, i = y * SIZE + x;
      if (Math.hypot((gx - cx) / (rx * 0.3), (gy - cy) / (ry * 0.34)) < 1.6) lakeInterior[i] = 1;
      if (land[i] && !lake[i]) walkable[i] = 1;
    }
    const reachable = reachableLandFromMainland(walkable, mainland, lakeInterior, SIZE, SIZE);
    for (let i = 0; i < land.length; i++) {
      const x = i % SIZE, y = Math.floor(i / SIZE), px = x + 0.5, py = y + 0.5;
      const gx = (px - viewport.left) / viewport.scale, gy = (py - viewport.top) / viewport.scale;
      const lakeNoise = shapeNoise(gx * scale * 3, gy * scale * 3);
      if (!lakeInterior[i] || !walkable[i] || reachable[i] ||
          isCentralContinentIsland(shape, islandX[i], islandY[i], islandAmount, lakeNoise, islandThreshold)) continue;
      land[i] = 0;
      lake[i] = 1;
    }
  }
  const landHeights = [], landWetness = [];
  for (let i = 0; i < land.length; i++) {
    if (!continentLand[i]) continue;
    landHeights.push(height[i]);
    landWetness.push(wetness[i]);
  }
  const share = (key, fallback) => {
    const value = Number(continent[key]);
    return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : fallback;
  };
  const desert = share('desert', 0.16), forest = share('forest', 0.3), savanna = share('savanna', 0.18);
  const mountainAt = quantile(landHeights, 1 - share('mountains', 0.07));
  const desertAt = quantile(landWetness.slice(), desert);
  const forestAt = quantile(landWetness.slice(), 1 - forest);
  const savannaAt = quantile(landWetness, Math.min(desert + savanna, 1 - forest));
  const lakeShare = share('lakes', 0.025);
  const lakeCandidates = [];
  for (let i = 0; i < continentLand.length; i++) if (continentLand[i]) lakeCandidates.push(i);
  const lakeAt = lakeCandidates.length && lakeShare
    ? quantile(lakeCandidates.map(i => hollow[i]), 1 - Math.min(1, lakeShare * landHeights.length / lakeCandidates.length))
    : Infinity;
  const ordinaryLakes = new Uint8Array(land.length);
  for (const i of lakeCandidates) if (hollow[i] >= lakeAt && height[i] < mountainAt) ordinaryLakes[i] = 1;
  smoothLakeMask(ordinaryLakes, i => continentLand[i] && height[i] < mountainAt);
  removeTinyLakeBlobs(ordinaryLakes, Math.max(4, Math.round(4 * viewport.scale * viewport.scale)));
  for (let i = 0; i < lake.length; i++) if (ordinaryLakes[i]) lake[i] = 1;
  const lakeInSea = new Uint8Array(lake.length);
  const coastalLakeDistance = Math.max(1, viewport.scale);
  for (let i = 0; i < lake.length; i++) {
    if (!continentLand[i] || !lake[i] || oceanCoast[i] > coastalLakeDistance) continue;
    const x = i % SIZE, y = Math.floor(i / SIZE);
    for (const [dx, dy] of DIRECTIONS) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < SIZE && ny < SIZE && !continentLand[ny * SIZE + nx]) {
        lakeInSea[ny * SIZE + nx] = 1;
      }
    }
  }
  for (let i = 0; i < lake.length; i++) if (lakeInSea[i]) lake[i] = 1;
  fillTinyLandIslands(lake, continentLand, i => {
    const x = i % SIZE, y = Math.floor(i / SIZE), px = x + 0.5, py = y + 0.5;
    const gx = (px - viewport.left) / viewport.scale, gy = (py - viewport.top) / viewport.scale;
    const lakeNoise = shapeNoise(gx * scale * 3, gy * scale * 3);
    return isCentralContinentIsland(shape, islandX[i], islandY[i], islandAmount, lakeNoise, islandThreshold);
  });
  const visibleLand = new Uint8Array(land.length);
  for (let i = 0; i < land.length; i++) visibleLand[i] = land[i] && !lake[i] ? 1 : 0;
  if (continent.removeIsolatedLandCells !== false) {
    removeIsolatedLandCells(visibleLand, SIZE, SIZE);
    removeIsolatedPreviewLandCells(visibleLand, cols, rows, viewport);
  }
  for (let i = 0; i < land.length; i++) if (land[i] && !lake[i] && !visibleLand[i]) land[i] = 0;
  const biomes = new Array(SIZE * SIZE);
  for (let i = 0; i < land.length; i++) {
    if (!land[i]) continue;
    const mountain = height[i] >= mountainAt, desert = wetness[i] <= desertAt;
    biomes[i] = mountain ? (desert ? 'desert-mountain' : 'mountain') : desert ? 'desert' :
      wetness[i] >= forestAt ? 'forest' : wetness[i] <= savannaAt ? 'savanna' : 'grass';
  }

  const pixels = new Uint8ClampedArray(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const i = y * SIZE + x;
      const inside = x + 0.5 >= viewport.left && y + 0.5 >= viewport.top &&
        x + 0.5 <= viewport.left + viewport.mapWidth && y + 0.5 <= viewport.top + viewport.mapHeight;
      const nearSea = DIRECTIONS.some(([dx, dy]) => !land[(y + dy) * SIZE + x + dx]);
      const nearLake = DIRECTIONS.some(([dx, dy]) => lake[(y + dy) * SIZE + x + dx]);
      const color = inside ? palette(seed, x, y, land[i] === 1, nearSea || nearLake, lake[i] === 1, biomes[i]) : [0, 0, 0];
      const p = i * 4;
      pixels[p] = color[0]; pixels[p + 1] = color[1]; pixels[p + 2] = color[2]; pixels[p + 3] = 255;
    }
  }
  canvases.forEach(element => {
    const canvas = /** @type {HTMLCanvasElement} */ (element);
    if (canvas.width !== SIZE) canvas.width = SIZE;
    if (canvas.height !== SIZE) canvas.height = SIZE;
    const context = canvas.getContext('2d');
    if (!context) return;
    const image = context.createImageData(SIZE, SIZE);
    image.data.set(pixels);
    context.putImageData(image, 0, 0);
    canvas.dataset.seed = seedTextValue;
    canvas.dataset.shape = shape;
    canvas.dataset.previewKind = 'generated-world';
    canvas.dataset.cols = String(cols);
    canvas.dataset.rows = String(rows);
  });
}

export function renderSavedMapPreview(canvas, map) {
  drawSavedMapPreview(canvas, map);
}
