// editor: the game's logic, run in Node (moved from tests/editor.spec.mjs; see tests/node/game.mjs)
import { test } from 'node:test';
import { expect } from './expect.mjs';
import { sim } from './game.mjs';

test('a map made in the editor is saved and played in Endless as a custom map (#37)', async () => {
  expect(await sim.handMadeMap()).toEqual({
    empty: 0, saved: true, chosen: 'Пруд', size: [30, 30], hall: [540, 420],
    water: 8, pondHole: true, tree: true, apple: true, spawner: 'iron', coal: true,
    wall: 'wall_stone', boar: true, sand: true, cactus: true, border: true, settlers: 2
  });
});

test('a generated map saved from the editor loads back exactly (#37)', async () => {
  const r = await sim.generatedRoundTrip();
  expect(r.same).toBe(true);
  expect(r.things).toBeGreaterThan(100);
  expect(r.beachesBefore).toBeGreaterThan(0);
  expect(r.beachesAfter).toBe(r.beachesBefore);
  expect(r.beachRunsPreserved).toBe(true);
});

test('saving a generated continent keeps its shoreline sand', async () => {
  const result = await sim.generatedContinentBeachSave();
  expect(result.saved).toBe(true);
  expect(result.beachesBefore).toBeGreaterThan(0);
  expect(result.savedBeaches).toBe(result.beachesBefore);
  expect(result.beachesAfterSave).toBe(result.beachesBefore);
});

test('a generated map saves its beaches before the camera moves, then loads them in Endless', async () => {
  const result = await sim.generatedSavedMapWithoutCameraMove();
  expect(result.saved).toBe(true);
  expect(result.savedBeaches).toBeGreaterThan(0);
  expect(result.loadedBeaches).toBe(result.savedBeaches);
  expect(result.regeneratedBeaches).toBe(result.savedBeaches);
});

test('the same tool again clears the tile; another thing replaces it (#143)', async () => {
  expect(await sim.toggleClear()).toEqual({ treeCleared: true, replaced: true, sandCleared: true, rockOnSand: true, pondCleared: true });
});

test('editor outposts become enemy camps at their marked tiles; no markers means no camps', async () => {
  const result = await sim.outpostCamps({});
  expect(result).toMatchObject({ markersSaved: 2, ruinsSaved: 1, placed: [[36, 64], [92, 64]], none: true });
  expect(result.ruinsPlaced).toBeGreaterThan(0);
});
