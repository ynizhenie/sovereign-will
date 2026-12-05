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
  [0, 1, 0.17], [1, 2, 0.21], [2, 3, 0.16],
  [1, 5, 0.22], [2, 6, 0.16],
  [4, 5, 0.18], [5, 9, 0.23], [8, 9, 0.16], [9, 13, 0.21], [12, 13, 0.18],
  [5, 6, 0.15], [6, 10, 0.22], [10, 9, 0.17],
  [6, 7, 0.19], [10, 11, 0.24], [10, 14, 0.16], [13, 14, 0.23], [14, 15, 0.18]
];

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

function distanceToSegment(x, y, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length)) : 0;
  return Math.hypot(x - (ax + dx * t), y - (ay + dy * t));
}

/** @param {number[] | null} [bayAngles] */
export function continentShapeElevation(shape, x, y, noise, shapeCount = shape === 'bays' ? 4 : 2, bayAngles = null) {
  const jitter = noise - 0.5;
  const oval = 1 - Math.hypot(x, y);
  if (shape === 'archipelago') {
    let islands = -Infinity, bridges = -Infinity;
    for (const [cx, cy, radius] of ARCHIPELAGO_ISLANDS) islands = Math.max(islands, radius - Math.hypot(x - cx, y - cy));
    for (const [from, to, width] of ARCHIPELAGO_LINKS) {
      const [ax, ay] = ARCHIPELAGO_ISLANDS[from], [bx, by] = ARCHIPELAGO_ISLANDS[to];
      bridges = Math.max(bridges, width - distanceToSegment(x, y, ax, ay, bx, by));
    }
    return Math.max(islands, bridges) + jitter * 0.05;
  }
  if (shape === 'linked') {
    const west = 1 - Math.hypot((x + 0.48) / 0.46, y / 0.76);
    const east = 1 - Math.hypot((x - 0.48) / 0.46, y / 0.76);
    const offsets = LINKED_BRIDGE_OFFSETS[Math.max(1, Math.min(2, Math.floor(shapeCount)))];
    let bridge = -Infinity;
    for (const offset of offsets) bridge = Math.max(bridge, 0.24 - Math.abs(y - offset));
    bridge -= Math.max(0, Math.abs(x) - 0.52);
    return Math.max(west, east, bridge) + jitter * 0.1;
  }
  if (shape === 'bays') {
    let notch = 0;
    const bayCount = Math.max(4, Math.min(8, Math.floor(shapeCount)));
    const angles = bayAngles || Array.from({ length: bayCount }, (_, i) => 0.25 + Math.PI * 2 * i / bayCount);
    for (const angle of angles) {
      const difference = Math.abs(Math.atan2(Math.sin(Math.atan2(y, x) - angle), Math.cos(Math.atan2(y, x) - angle)));
      if (Math.hypot(x, y) > 0.28 && difference < 0.17) notch = Math.max(notch, 0.62 * (1 - difference / 0.17));
    }
    return oval + jitter * 0.9 - notch;
  }
  if (shape === 'boomerang') {
    const upperArm = 0.28 - distanceToSegment(x, y, -0.48, 0, 0.82, -0.64);
    const lowerArm = 0.28 - distanceToSegment(x, y, -0.48, 0, 0.82, 0.64);
    return Math.max(upperArm, lowerArm) + jitter * 0.16;
  }
  if (shape === 'crescent') {
    const outer = 1 - Math.hypot(x, y);
    const inner = Math.hypot((x - 0.44) / 0.94, y / 0.75) - 0.58;
    return Math.min(outer, inner) + jitter * 0.1;
  }
  if (shape === 'star') {
    let arms = -Infinity;
    for (let i = 0; i < 5; i++) {
      const angle = -Math.PI / 2 + i * Math.PI * 2 / 5;
      arms = Math.max(arms, 0.22 - distanceToSegment(x, y, 0, 0, Math.cos(angle) * 0.82, Math.sin(angle) * 0.82));
    }
    return Math.max(0.3 - Math.hypot(x, y), arms) + jitter * 0.12;
  }
  return oval + jitter * 0.9;
}

export function isCentralContinentLake(shape, x, y, noise = 0.5) {
  const radius = Math.hypot(x / 0.3, y / 0.34);
  return shape === 'lake' && radius < 1 + (noise - 0.5) * 0.5;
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
