export const CONTINENT_SHAPES = ['classic', 'linked', 'lake', 'bays', 'boomerang'];
export const DEFAULT_CONTINENT_SHAPE = 'classic';

export function isContinentShape(shape) {
  return CONTINENT_SHAPES.includes(shape);
}

function distanceToSegment(x, y, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length)) : 0;
  return Math.hypot(x - (ax + dx * t), y - (ay + dy * t));
}

export function continentShapeElevation(shape, x, y, noise) {
  const jitter = noise - 0.5;
  const oval = 1 - Math.hypot(x, y);
  if (shape === 'linked') {
    const west = 1 - Math.hypot((x + 0.48) / 0.46, y / 0.76);
    const east = 1 - Math.hypot((x - 0.48) / 0.46, y / 0.76);
    const bridge = Math.max(0.24 - Math.abs(y - 0.24), 0.24 - Math.abs(y + 0.24)) - Math.max(0, Math.abs(x) - 0.52);
    return Math.max(west, east, bridge) + jitter * 0.1;
  }
  if (shape === 'bays') {
    let notch = 0;
    for (const angle of [0.25, 1.85, 3.55, 5.2]) {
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
