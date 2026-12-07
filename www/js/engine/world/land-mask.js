// Remove a lone land tile surrounded by water; evaluate from the original mask so removals are simultaneous.
export function removeIsolatedLandCells(mask, cols, rows) {
  const original = mask.slice();
  let removed = 0;
  for (let gy = 1; gy < rows - 1; gy++) {
    for (let gx = 1; gx < cols - 1; gx++) {
      const i = gy * cols + gx;
      if (!original[i] || original[i - 1] || original[i + 1] || original[i - cols] || original[i + cols]) continue;
      mask[i] = 0;
      removed++;
    }
  }
  return removed;
}
