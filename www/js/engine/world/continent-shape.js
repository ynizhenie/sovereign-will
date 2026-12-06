export const CONTINENT_SHAPES = ['classic', 'lake', 'linked', 'bays', 'boomerang', 'archipelago', 'crescent', 'star'];
export const DEFAULT_CONTINENT_SHAPE = 'classic';

const LINKED_BRIDGE_OFFSETS = [[], [0], [-0.24, 0.24]];
const ARCHIPELAGO_ISLANDS = [
  [-0.58, -0.55, 0.19], [-0.25, -0.62, 0.18], [0.12, -0.55, 0.2], [0.55, -0.47, 0.19],
  [-0.65, -0.18, 0.18], [-0.28, -0.2, 0.21], [0.16, -0.12, 0.19], [0.58, -0.08, 0.18],
  [-0.6, 0.18, 0.19], [-0.2, 0.15, 0.2], [0.26, 0.26, 0.18], [0.62, 0.3, 0.2],
  [-0.48, 0.55, 0.18], [-0.05, 0.55, 0.21], [0.32, 0.55, 0.19], [0.65, 0.62, 0.18]
];
const ARCHIPELAGO_LINKS = [
  [1, 5, 0.22], [5, 9, 0.23], [9, 13, 0.21], [5, 6, 0.15], [6, 10, 0.22], [10, 14, 0.16],
  [0, 1, 0.17], [1, 2, 0.21], [2, 3, 0.16],
  [2, 6, 0.16], [4, 5, 0.18], [8, 9, 0.16], [12, 13, 0.18],
  [6, 7, 0.19], [10, 11, 0.24], [13, 14, 0.23], [14, 15, 0.18], [10, 9, 0.17]
];
const COASTAL_ISLAND_CENTERS = [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]];

function addCoastalIslands(elevation, x, y, islandCount) {
  for (let i = 0; i < islandCount; i++) {
    const [cx, cy] = COASTAL_ISLAND_CENTERS[i];
    const dx = x - cx, dy = y - cy;
    if (Math.abs(dx) >= 0.09 || Math.abs(dy) >= 0.09) continue;
    elevation = Math.max(elevation, 0.17 - Math.hypot(dx, dy));
  }
  return elevation;
}

export function isContinentShape(shape) {
  return CONTINENT_SHAPES.includes(shape);
}

function hashSeed(seed) {
  let hash = 2166136261;
  for (const character of String(seed || 'default-world-seed')) {
    hash ^= character.charCodeAt(0);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash;
}

function randomForSeed(seed) {
  let state = hashSeed(seed);
  return () => {
    let value = state = (state + 0x6D2B79F5) >>> 0;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function continentShapeCountForSeed(shape, seed) {
  const minimum = shape === 'linked' ? 1 : shape === 'bays' ? 4 : null;
  const range = shape === 'linked' ? 2 : shape === 'bays' ? 5 : null;
  if (minimum === null || range === null) return null;
  return minimum + hashSeed(seed) % range;
}

export function continentBayAnglesForSeed(seed) {
  const count = 4 + hashSeed(seed) % 5;
  const random = randomForSeed(seed);
  const minGap = 0.42;
  const angles = [];
  for (let attempt = 0; angles.length < count && attempt < 1000; attempt++) {
    const angle = random() * Math.PI * 2;
    if (angles.every(existing => {
      const difference = Math.abs(angle - existing);
      return Math.min(difference, Math.PI * 2 - difference) >= minGap;
    })) angles.push(angle);
  }
  if (angles.length !== count) throw new Error(`Could not place all continent bays for seed "${seed}"`);
  return angles.sort((a, b) => a - b);
}

export function centralLakeIslandThresholdForSeed(seed) {
  return hashSeed(seed) / 4294967296;
}

function distanceToSegment(x, y, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length)) : 0;
  return Math.hypot(x - (ax + dx * t), y - (ay + dy * t));
}

/** @param {number[] | null} [bayAngles] */
export function continentShapeElevation(shape, x, y, noise, shapeCount = shape === 'bays' ? 4 : 2, bayAngles = null, islandAmount = 0) {
  const jitter = noise - 0.5;
  const islands = Number.isFinite(islandAmount) ? Math.max(0, Math.min(1, islandAmount)) : 0;
  const coastalShape = shape === 'classic' || shape === 'bays' || shape === 'boomerang' || shape === 'crescent';
  const islandCount = coastalShape ? Math.round(islands * COASTAL_ISLAND_CENTERS.length) : 0;
  const contractedX = x * (1 + islands * 0.4);
  const contractedY = y * (1 + islands * 0.4);
  if (shape === 'archipelago') {
    let land = -Infinity, bridges = -Infinity;
    for (const [cx, cy, radius] of ARCHIPELAGO_ISLANDS) {
      land = Math.max(land, radius * (1 - islands * 0.18) - Math.hypot(x - cx, y - cy));
    }
    const linkCount = Math.max(4, Math.round(ARCHIPELAGO_LINKS.length * (1 - islands * 0.75)));
    for (let i = 0; i < linkCount; i++) {
      const [from, to, width] = ARCHIPELAGO_LINKS[i];
      const [ax, ay] = ARCHIPELAGO_ISLANDS[from], [bx, by] = ARCHIPELAGO_ISLANDS[to];
      bridges = Math.max(bridges, width * (1 - islands * 0.82) - distanceToSegment(x, y, ax, ay, bx, by));
    }
    return Math.max(land, bridges) + jitter * (0.05 + islands * 0.3);
  }
  if (shape === 'linked') {
    const west = 1 - Math.hypot((x + 0.48) / 0.46, y / 0.76);
    const east = 1 - Math.hypot((x - 0.48) / 0.46, y / 0.76);
    const offsets = LINKED_BRIDGE_OFFSETS[Math.max(1, Math.min(2, Math.floor(shapeCount)))];
    let bridge = -Infinity;
    const bridgeCount = Math.max(0, offsets.length - Math.round(islands * offsets.length));
    for (let i = 0; i < bridgeCount; i++) bridge = Math.max(bridge, 0.24 * (1 - islands * 0.65) - Math.abs(y - offsets[i]));
    bridge -= Math.max(0, Math.abs(x) - 0.52);
    return Math.max(west, east, bridge) + jitter * (0.1 + islands * 0.3);
  }
  if (shape === 'bays') {
    let notch = 0;
    const bayCount = Math.max(4, Math.min(8, Math.floor(shapeCount)));
    const angles = bayAngles || Array.from({ length: bayCount }, (_, i) => 0.25 + Math.PI * 2 * i / bayCount);
    for (const angle of angles) {
      const difference = Math.abs(Math.atan2(Math.sin(Math.atan2(contractedY, contractedX) - angle), Math.cos(Math.atan2(contractedY, contractedX) - angle)));
      if (Math.hypot(contractedX, contractedY) > 0.28 && difference < 0.17) notch = Math.max(notch, 0.62 * (1 - difference / 0.17));
    }
    return addCoastalIslands(1 - Math.hypot(contractedX, contractedY) + jitter * 0.9 * (1 - islands) - notch, x, y, islandCount);
  }
  if (shape === 'boomerang') {
    const upperArm = 0.28 - distanceToSegment(contractedX, contractedY, -0.48, 0, 0.82, -0.64);
    const lowerArm = 0.28 - distanceToSegment(contractedX, contractedY, -0.48, 0, 0.82, 0.64);
    return addCoastalIslands(Math.max(upperArm, lowerArm) + jitter * 0.16 * (1 - islands), x, y, islandCount);
  }
  if (shape === 'crescent') {
    const outer = 1 - Math.hypot(contractedX, contractedY);
    const inner = Math.hypot((contractedX - 0.44) / 0.94, contractedY / 0.75) - 0.58;
    return addCoastalIslands(Math.min(outer, inner) + jitter * 0.1 * (1 - islands), x, y, islandCount);
  }
  if (shape === 'classic') {
    return addCoastalIslands(1 - Math.hypot(contractedX, contractedY) + jitter * 0.9 * (1 - islands), x, y, islandCount);
  }
  if (shape === 'star') {
    let arms = -Infinity;
    for (let i = 0; i < 5; i++) {
      const angle = -Math.PI / 2 + i * Math.PI * 2 / 5;
      const separatedTip = i < Math.round(islands * 5);
      const innerRadius = separatedTip ? 0.5 : 0;
      const width = separatedTip ? 0.18 : 0.22;
      arms = Math.max(arms, width - distanceToSegment(
        x, y, Math.cos(angle) * innerRadius, Math.sin(angle) * innerRadius,
        Math.cos(angle) * 0.82, Math.sin(angle) * 0.82
      ));
    }
    return Math.max(0.3 - Math.hypot(x, y), arms) + jitter * 0.12 * (1 - islands);
  }
  return 1 - Math.hypot(x, y) + jitter * (0.9 + islands * 0.15);
}

export function isCentralContinentIsland(shape, x, y, islandAmount = 0, noise = 0.5, islandThreshold = 0) {
  const islands = Number.isFinite(islandAmount) ? Math.max(0, Math.min(1, islandAmount)) : 0;
  const threshold = Number.isFinite(islandThreshold) ? Math.max(0, Math.min(1, islandThreshold)) : 0;
  if ((shape !== 'lake' && shape !== 'crescent') || islands <= threshold) return false;
  const growth = (islands - threshold) / (1 - threshold);
  const radius = growth * 0.17;
  // The crescent hollow is centered at x=.44 after the shape contracts its coordinates.
  const islandX = shape === 'crescent' ? x - 0.44 / (1 + islands * 0.4) : x;
  return Math.hypot(islandX / radius, y / (radius * 1.1)) < 1 + (noise - 0.5) * 0.24;
}

export function isCentralContinentLake(shape, x, y, noise = 0.5, islandAmount = 0, islandThreshold = 0) {
  const radius = Math.hypot(x / 0.3, y / 0.34);
  return shape === 'lake' && radius < 1 + (noise - 0.5) * 0.5 &&
    !isCentralContinentIsland(shape, x, y, islandAmount, noise, islandThreshold);
}

export function reachableLandFromMainland(land, mainland, lakeInterior, cols, rows) {
  const reachable = new Uint8Array(land.length), queue = new Int32Array(land.length);
  let tail = 0;
  for (let i = 0; i < land.length; i++) {
    if (!land[i] || !mainland[i] || lakeInterior[i]) continue;
    reachable[i] = 1;
    queue[tail++] = i;
  }
  for (let head = 0; head < tail; head++) {
    const i = queue[head], x = i % cols, y = Math.floor(i / cols);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      const next = ny * cols + nx;
      if (!land[next] || reachable[next]) continue;
      reachable[next] = 1;
      queue[tail++] = next;
    }
  }
  return reachable;
}
