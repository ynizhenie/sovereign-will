import { test } from 'node:test';
import { expect } from './expect.mjs';
import { removeIsolatedLandCells } from '../../www/js/engine/world/land-mask.js';

test('removes a single land tile surrounded by water but keeps connected land', () => {
  const cols = 7, rows = 7, land = new Uint8Array(cols * rows);
  const at = (x, y) => y * cols + x;
  land[at(3, 3)] = 1;
  land[at(1, 1)] = 1;
  land[at(2, 1)] = 1;
  land[at(4, 4)] = 1;
  land[at(4, 5)] = 1;
  land[at(5, 5)] = 1;

  expect(removeIsolatedLandCells(land, cols, rows)).toBe(1);
  expect(land[at(3, 3)]).toBe(0);
  expect(land[at(1, 1)]).toBe(1);
  expect(land[at(2, 1)]).toBe(1);
  expect(land[at(4, 4)]).toBe(1);
  expect(land[at(4, 5)]).toBe(1);
  expect(land[at(5, 5)]).toBe(1);
});
