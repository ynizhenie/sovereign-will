import { test, expect, openGame, sim } from './helpers.mjs';

test('a marked resource surrounded by ruin walls is inactive during the day', async ({ page }) => {
  const errors = await openGame(page);
  expect(await sim(page, 'markedResourceBlockedByRuinWalls', {})).toEqual({ blocked: true, grayFrame: true });
  expect(errors).toEqual([]);
});

test('reachable marked resources stay active even where only a settler can fit', async ({ page }) => {
  const errors = await openGame(page);
  expect(await sim(page, 'reachableMarkedResourcesStayActive', {})).toEqual({
    workerCanReach: true,
    hallSizedApproachUnavailable: true,
    allActive: true
  });
  expect(errors).toEqual([]);
});
