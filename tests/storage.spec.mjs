import { test, expect } from './helpers.mjs';
import { openGame, sim } from './helpers.mjs';

test('a warehouse costs 5 wood, and tapping it shows no storage window (#141)', async ({ page }) => {
  await openGame(page);
  expect(await page.evaluate(() => GAME_CONFIG.buildings.warehouse.cost)).toEqual({ wood: 5 });
  await expect(page.locator('#storage-popup')).toHaveCount(0);
});

test('a settler can reach the town hall from a nearby walkable tile', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  const result = await page.evaluate(async () => {
    isPaused = true;
    window.sim.helpers.clearResources();
    game.buildings.length = 0;
    game.enemyTents.length = 0;
    const { getTownHallApproachPoint, stock } =
      await import('/js/domains/colony/storage/storage.rules.js');
    const { goDeliver } = await import('/js/domains/colony/storage/storage.behaviours.js');
    const hallTile = getGridPos(townHall.x, townHall.y);
    townHall.x = 5 * TILE_SIZE + 15;
    townHall.y = hallTile.gy * TILE_SIZE + 15;
    resetTileIndex();
    const settler = window.sim.helpers.makeSettler(911, townHall.x - TILE_SIZE * 4, townHall.y);
    game.settlers.length = 0;
    game.settlers.push(settler);
    stock.wood = 0;
    settler.carrying = { type: 'wood', amount: 1 };
    for (let i = 0; i < 240; i++) {
      game.pathTick++;
      goDeliver(settler, { dt: 1 / 60, isWaveActive: false });
      if (!settler.carrying) break;
    }
    const point = getTownHallApproachPoint(settler);
    const tile = point && getGridPos(point.x, point.y);
    return {
      delivered: !settler.carrying,
      stock: stock.wood,
      walkable: !!tile && !isTileBlockedForSettler(tile.gx, tile.gy),
      distanceToHall: Math.hypot(settler.x - townHall.x, settler.y - townHall.y)
    };
  });
  expect(result.delivered).toBe(true);
  expect(result.stock).toBe(1);
  expect(result.walkable).toBe(true);
  expect(result.distanceToHall).toBeGreaterThan(47);
  expect(errors).toEqual([]);
});
