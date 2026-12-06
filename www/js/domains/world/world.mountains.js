/**
 * @param {number} cols
 * @param {number} rows
 * @param {number} target
 * @param {Uint8Array} eligible
 * @param {() => number} random
 */
export function createMountainMask(cols, rows, target, eligible, random) {
  const available = eligible.slice();
  const mountains = new Uint8Array(cols * rows);
  const attempts = Math.min(400, Math.max(30, Math.ceil(target / 4)));
  let placed = 0;

  for (let attempt = 0; attempt < attempts && placed < target; attempt++) {
    const candidates = [];
    for (let index = 0; index < available.length; index++) {
      if (available[index]) candidates.push(index);
    }
    if (!candidates.length) break;

    const anchor = candidates[Math.floor(random() * candidates.length)];
    const anchorX = anchor % cols, anchorY = Math.floor(anchor / cols);
    const width = 4 + Math.floor(random() * 6), height = 4 + Math.floor(random() * 6);
    const left = Math.max(0, Math.min(cols - width, anchorX - Math.floor(width / 2)));
    const top = Math.max(0, Math.min(rows - height, anchorY - Math.floor(height / 2)));
    const centerX = left + (width - 1) / 2, centerY = top + (height - 1) / 2;
    const waves = 2 + Math.floor(random() * 2), phase = random() * Math.PI * 2;
    const amplitude = 0.1 + random() * 0.15;
    const patch = [];

    for (let gy = top; gy < top + height; gy++) {
      for (let gx = left; gx < left + width; gx++) {
        const index = gy * cols + gx;
        if (!available[index]) continue;
        const dx = (gx - centerX) / (width / 2), dy = (gy - centerY) / (height / 2);
        const distance = Math.hypot(dx, dy), angle = Math.atan2(dy, dx);
        const edge = 0.85 + Math.sin(angle * waves + phase) * amplitude;
        if (distance <= edge) patch.push({ index, distance });
      }
    }
    patch.sort((a, b) => a.distance - b.distance);
    if (!patch.length) {
      available[anchor] = 0;
      continue;
    }
    for (const tile of patch) {
      if (placed >= target) break;
      mountains[tile.index] = 1;
      available[tile.index] = 0;
      placed++;
    }
  }
  return mountains;
}
