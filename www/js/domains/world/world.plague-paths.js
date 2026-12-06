/**
 * @param {number} cols
 * @param {number} rows
 * @param {(gx: number, gy: number) => boolean} isBlocked
 * @param {number} hallX
 * @param {number} hallY
 */
export function createPlagueReachableGrid(cols, rows, isBlocked, hallX, hallY) {
  const reachable = new Uint8Array(cols * rows), queue = [];
  for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
    const gx = hallX + dx, gy = hallY + dy;
    if (gx < 0 || gy < 0 || gx >= cols || gy >= rows || isBlocked(gx, gy)) continue;
    const index = gy * cols + gx;
    if (!reachable[index]) { reachable[index] = 1; queue.push(index); }
  }
  for (let i = 0; i < queue.length; i++) {
    const index = queue[i], gx = index % cols, gy = Math.floor(index / cols);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = gx + dx, y = gy + dy, next = y * cols + x;
      if (x < 0 || y < 0 || x >= cols || y >= rows ||
          reachable[next] || isBlocked(x, y)) continue;
      reachable[next] = 1;
      queue.push(next);
    }
  }
  return reachable;
}

/** @param {Uint8Array} reachable @param {number} cols @param {number} rows */
export function hasReachablePlagueEdge(reachable, cols, rows) {
  for (let gx = 0; gx < cols; gx++) {
    if (reachable[gx] || reachable[(rows - 1) * cols + gx]) return true;
  }
  for (let gy = 1; gy < rows - 1; gy++) {
    if (reachable[gy * cols] || reachable[gy * cols + cols - 1]) return true;
  }
  return false;
}

/**
 * @param {number} cols
 * @param {number} rows
 * @param {() => number} random
 */
export function createPlagueEdgeEntrances(cols, rows, random) {
  const count = 2 + Math.floor(random() * 3);
  const entries = [];
  const minSpacing = Math.min(cols, rows) * 0.25;
  for (let attempt = 0; entries.length < count && attempt < 120; attempt++) {
    const side = Math.floor(random() * 4);
    const length = side < 2 ? cols : rows;
    const along = 2 + Math.floor(random() * Math.max(1, length - 4));
    const point = side === 0 ? { gx: along, gy: 0 }
      : side === 1 ? { gx: along, gy: rows - 1 }
        : side === 2 ? { gx: 0, gy: along }
          : { gx: cols - 1, gy: along };
    if (entries.every(entry => Math.hypot(entry.gx - point.gx, entry.gy - point.gy) >= minSpacing)) {
      entries.push(point);
    }
  }
  return entries;
}

/**
 * @param {{ gx: number, gy: number }} entry
 * @param {Uint8Array} reachable
 * @param {number} cols
 * @param {number} rows
 * @param {number} hallX
 * @param {number} hallY
 */
export function findPlaguePathTarget(entry, reachable, cols, rows, hallX, hallY) {
  let target = null, nearest = Infinity;
  for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
    const gx = hallX + dx, gy = hallY + dy;
    if (gx < 0 || gy < 0 || gx >= cols || gy >= rows ||
        !reachable[gy * cols + gx]) continue;
    const distance = Math.hypot(entry.gx - gx, entry.gy - gy);
    if (distance < nearest) { nearest = distance; target = { gx, gy }; }
  }
  return target;
}

function appendOrthogonalRoutePoint(route, target, random) {
  let current = route[route.length - 1];
  while (current.gx !== target.gx || current.gy !== target.gy) {
    const dx = target.gx - current.gx, dy = target.gy - current.gy;
    const moveX = dx !== 0 && (dy === 0 || (Math.abs(dx) === Math.abs(dy) && random() < 0.5) ||
      Math.abs(dx) > Math.abs(dy));
    current = {
      gx: current.gx + (moveX ? Math.sign(dx) : 0),
      gy: current.gy + (!moveX ? Math.sign(dy) : 0)
    };
    route.push(current);
  }
}

/**
 * @param {{ gx: number, gy: number }} start
 * @param {{ gx: number, gy: number }} end
 * @param {number} cols
 * @param {number} rows
 * @param {() => number} random
 */
export function createPlagueEnemyRoute(start, end, cols, rows, random) {
  const dx = end.gx - start.gx, dy = end.gy - start.gy;
  const length = Math.hypot(dx, dy);
  if (!length) return [start];
  const perpendicular = { x: -dy / length, y: dx / length };
  const bend = Math.min(8, Math.max(3, length * 0.18));
  const side = random() < 0.5 ? -1 : 1;
  const control1 = {
    x: start.gx + dx / 3 + perpendicular.x * side * (2 + random() * bend),
    y: start.gy + dy / 3 + perpendicular.y * side * (2 + random() * bend)
  };
  const control2 = {
    x: start.gx + dx * 2 / 3 - perpendicular.x * side * (2 + random() * bend),
    y: start.gy + dy * 2 / 3 - perpendicular.y * side * (2 + random() * bend)
  };
  const route = [{ gx: start.gx, gy: start.gy }];
  const segments = Math.ceil(length * 5);
  for (let step = 1; step <= segments; step++) {
    const t = step / segments, inverse = 1 - t;
    const gx = Math.max(0, Math.min(cols - 1, Math.round(
      inverse ** 3 * start.gx + 3 * inverse ** 2 * t * control1.x +
      3 * inverse * t ** 2 * control2.x + t ** 3 * end.gx
    )));
    const gy = Math.max(0, Math.min(rows - 1, Math.round(
      inverse ** 3 * start.gy + 3 * inverse ** 2 * t * control1.y +
      3 * inverse * t ** 2 * control2.y + t ** 3 * end.gy
    )));
    appendOrthogonalRoutePoint(route, { gx, gy }, random);
  }
  return route;
}

/**
 * @param {{ gx: number, gy: number }[]} route
 * @param {number} cols
 * @param {number} rows
 * @param {() => number} random
 */
export function createPlagueRouteCorridor(route, cols, rows, random) {
  const corridor = new Set(), phase = random() * Math.PI * 2;
  route.forEach((point, index) => {
    const radius = Math.sin(index * 0.18 + phase) > 0.25 ? 2 : 1;
    const maxDistance = radius === 2 ? 4.5 : 2;
    for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) {
      if (dx * dx + dy * dy > maxDistance) continue;
      const gx = point.gx + dx, gy = point.gy + dy;
      if (gx >= 0 && gy >= 0 && gx < cols && gy < rows) corridor.add(gy * cols + gx);
    }
  });
  return corridor;
}
