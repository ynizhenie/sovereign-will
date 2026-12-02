import { DEFAULT_CONTINENT_SHAPE, continentShapeElevation, createWorldSeed, isCentralContinentLake, isContinentShape, reachableLandFromMainland } from '../../engine/world/index.js';

const SIZE = 192;
const DIRECTIONS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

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
  if (lake) color = [41, 96, 123];
  else if (!land) color = [30, 67, 91];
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
  if (mode === 'generator') mode = active.querySelector('[data-back-to]')?.dataset.backTo || 'endless';
  const customSize = mode === 'editor'
    ? document.querySelector('[data-editor-size="custom"].active')
    : document.querySelector('[data-map-size="custom"].active');
  if (customSize) {
    const widthId = mode === 'editor' ? 'editor-map-cols' : 'map-cols';
    const heightId = mode === 'editor' ? 'editor-map-rows' : 'map-rows';
    const clean = value => {
      const number = Math.round(Number(value));
      return Number.isFinite(number) ? Math.max(128, Math.min(512, number)) : 192;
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

function removeSmallBlobs(land, cols, rows, keepOnlyMain = false) {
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
  const minimum = Math.max(1, Math.round(30 * SIZE * SIZE / (cols * rows)));
  for (const blob of blobs) {
    if (blob !== mainBlob && (keepOnlyMain || blob.length < minimum)) for (const i of blob) land[i] = 0;
  }
  return mainLand;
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

export function renderWorldPreviews(seedText, requestedShape, continent = {}) {
  const shape = isContinentShape(requestedShape) ? requestedShape : DEFAULT_CONTINENT_SHAPE;
  const canvases = [...document.querySelectorAll('[data-world-preview]')]
    .filter(element => !element.closest('[data-screen]')?.hidden);
  if (!canvases.length) return;

  const seedTextValue = String(seedText || 'default-world-seed'), seed = seedHash(seedTextValue);
  const random = createWorldSeed(seedTextValue).random;
  const shapeNoise = makeNoise(random), warpNoise = makeNoise(random);
  const heightNoise = makeNoise(random), wetNoise = makeNoise(random);
  // Keep the map parameters on the same RNG state as generation, which also creates hollow noise.
  makeNoise(random);
  const { cols, rows } = mapDimensions(), side = Math.min(cols, rows), scale = 6 / side;
  const cx = cols * (0.5 + (random() - 0.5) * 0.08), cy = rows * (0.5 + (random() - 0.5) * 0.08);
  const turn = random() * Math.PI, rx = cols * (0.41 + random() * 0.05), ry = rows * (0.35 + random() * 0.07);
  const marginValue = Number(continent.margin);
  const marginShare = Number.isFinite(marginValue) ? Math.max(0, Math.min(0.3, marginValue)) : 0.07;
  const marginTiles = Math.max(5, Math.round(side * marginShare));
  const cos = Math.cos(turn), sin = Math.sin(turn);
  const land = new Uint8Array(SIZE * SIZE), lake = new Uint8Array(SIZE * SIZE), elevation = new Float32Array(SIZE * SIZE);
  const height = new Float32Array(SIZE * SIZE), wetness = new Float32Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const gx = x / (SIZE - 1) * (cols - 1), gy = y / (SIZE - 1) * (rows - 1);
      const wx = gx + (warpNoise(gx * scale * 1.5, gy * scale * 1.5) - 0.5) * cols * 0.14;
      const wy = gy + (warpNoise(gx * scale * 1.5 + 50, gy * scale * 1.5 + 50) - 0.5) * rows * 0.14;
      const dx = wx - cx, dy = wy - cy;
      const u = (dx * cos + dy * sin) / rx, v = (-dx * sin + dy * cos) / ry;
      let value = continentShapeElevation(shape, u, v, shapeNoise(gx * scale, gy * scale));
      const fromEdge = Math.min(gx, gy, cols - 1 - gx, rows - 1 - gy);
      if (fromEdge < marginTiles) value = -1;
      else value -= Math.max(0, (marginTiles * 2 - fromEdge) / (marginTiles * 2)) * 0.7;
      const i = y * SIZE + x;
      elevation[i] = value;
      height[i] = value * 0.25 + heightNoise(gx * scale * 2.6, gy * scale * 2.6) +
        (heightNoise(gx * scale * 9, gy * scale * 9) - 0.5) * 0.15;
      wetness[i] = wetNoise(gx * scale * 1.3, gy * scale * 1.3);
      if (value > 0.08) {
        land[i] = 1;
        if (isCentralContinentLake(shape, u, v, shapeNoise(gx * scale * 3, gy * scale * 3))) lake[i] = 1;
      }
    }
  }
  smoothLand(land, elevation);
  const mainland = removeSmallBlobs(land, cols, rows, shape === 'archipelago');
  for (let i = 0; i < land.length; i++) if (!land[i]) lake[i] = 0;
  if (shape === 'lake') {
    const lakeInterior = new Uint8Array(land.length), walkable = new Uint8Array(land.length);
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      const gx = x / (SIZE - 1) * (cols - 1), gy = y / (SIZE - 1) * (rows - 1), i = y * SIZE + x;
      if (Math.hypot((gx - cx) / (rx * 0.3), (gy - cy) / (ry * 0.34)) < 1.6) lakeInterior[i] = 1;
      if (land[i] && !lake[i]) walkable[i] = 1;
    }
    const reachable = reachableLandFromMainland(walkable, mainland, lakeInterior, SIZE, SIZE);
    for (let i = 0; i < land.length; i++) {
      if (!lakeInterior[i] || !walkable[i] || reachable[i]) continue;
      land[i] = 0;
      lake[i] = 1;
    }
  }
  const coast = distanceFromSea(land);

  const landHeights = [], landWetness = [];
  for (let i = 0; i < land.length; i++) {
    if (!land[i]) continue;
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
  const biomes = new Array(SIZE * SIZE);
  for (let i = 0; i < land.length; i++) {
    if (!land[i]) continue;
    biomes[i] = height[i] >= mountainAt ? 'mountain' : wetness[i] <= desertAt ? 'desert' :
      wetness[i] >= forestAt ? 'forest' : wetness[i] <= savannaAt ? 'savanna' : 'grass';
  }

  const pixels = new Uint8ClampedArray(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const i = y * SIZE + x;
      const nearSea = DIRECTIONS.some(([dx, dy]) => !land[(y + dy) * SIZE + x + dx]);
      const nearLake = shape === 'lake' && DIRECTIONS.some(([dx, dy]) => lake[(y + dy) * SIZE + x + dx]);
      const gx = x / (SIZE - 1) * (cols - 1), gy = y / (SIZE - 1) * (rows - 1);
      const color = palette(seed, x, y, land[i] === 1, nearSea || nearLake, lake[i] === 1, biomes[i]);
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
  });
}
