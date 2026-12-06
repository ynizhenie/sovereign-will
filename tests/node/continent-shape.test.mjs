import { test } from 'node:test';
import { expect } from './expect.mjs';
import { centralLakeIslandThresholdForSeed, isCentralContinentIsland, isCentralContinentLake, reachableLandFromMainland } from '../../www/js/engine/world/continent-shape.js';

test('great lake and crescent islands grow with the island setting', () => {
  const threshold = centralLakeIslandThresholdForSeed('lake-island-test');
  const middle = (threshold + 1) / 2;
  expect(centralLakeIslandThresholdForSeed('lake-island-test')).toBe(threshold);
  expect(centralLakeIslandThresholdForSeed('another-lake-seed')).not.toBe(threshold);
  expect(isCentralContinentLake('lake', 0, 0, 0.5, 0, threshold)).toBe(true);
  expect(isCentralContinentIsland('lake', 0, 0, threshold, 0.5, threshold)).toBe(false);
  expect(isCentralContinentIsland('lake', 0, 0, middle, 0.5, threshold)).toBe(true);
  expect(isCentralContinentIsland('lake', 0.12, 0, middle, 0.5, threshold)).toBe(false);
  expect(isCentralContinentIsland('lake', 0.12, 0, 1, 0.5, threshold)).toBe(true);
  expect(isCentralContinentLake('lake', 0, 0, 0.5, 1, threshold)).toBe(false);
  const crescentAmount = middle;
  const cutoutCenter = 0.44 / (1 + crescentAmount * 0.4);
  expect(isCentralContinentIsland('crescent', cutoutCenter, 0, crescentAmount, 0.5, threshold)).toBe(true);
  expect(isCentralContinentIsland('crescent', 0.1, 0, crescentAmount, 0.5, threshold)).toBe(false);
});

test('lake access keeps connected peninsulas and excludes isolated islands', () => {
  const cols = 9, rows = 9;
  const land = new Uint8Array(cols * rows);
  const mainland = new Uint8Array(cols * rows);
  const lakeInterior = new Uint8Array(cols * rows);
  const tile = (x, y) => y * cols + x;

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (x === 0 || y === 0 || x === cols - 1 || y === rows - 1) {
        land[tile(x, y)] = 1;
        mainland[tile(x, y)] = 1;
      } else {
        lakeInterior[tile(x, y)] = 1;
      }
    }
  }
  for (const x of [1, 2, 3]) {
    land[tile(x, 4)] = 1;
    mainland[tile(x, 4)] = 1;
  }
  land[tile(6, 4)] = 1;
  mainland[tile(6, 4)] = 1;

  const reachable = reachableLandFromMainland(land, mainland, lakeInterior, cols, rows);
  expect(reachable[tile(3, 4)]).toBe(1);
  expect(reachable[tile(6, 4)]).toBe(0);
});
