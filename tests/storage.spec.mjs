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

test('a settler returns a torch via a reachable approach to the town hall', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  const result = await page.evaluate(async () => {
    window.sim.start('night-torch-town-hall-approach');
    window.sim.helpers.clearResources();
    game.buildings.length = 0;
    game.enemyTents.length = 0;
    resetTileIndex();
    const [{ getTownHallApproachPoint, stock }, { returnNightTorch }, movement] = await Promise.all([
      import('/js/domains/colony/storage/storage.rules.js'),
      import('/js/domains/colony/settlers/settlers.night.js'),
      import('/js/engine/movement/index.js')
    ]);
    const settler = window.sim.helpers.makeSettler(912, townHall.x - TILE_SIZE * 4, townHall.y - TILE_SIZE * 4);
    game.settlers = [settler];
    const first = getTownHallApproachPoint(settler);
    if (!first) throw new Error('No town hall approach point');
    const firstTile = getGridPos(first.x, first.y);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const gx = firstTile.gx + dx, gy = firstTile.gy + dy;
      if (!movement.isTileBlockedForSettler(gx, gy)) game.naturalRocks.push({ x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 });
    }
    resetTileIndex();
    const firstIsReachable = movement.getReachSteps(
      movement.getSettlerReach(settler), firstTile.gx, firstTile.gy
    ) >= 0;
    const approach = getTownHallApproachPoint(settler);
    const approachTile = approach && getGridPos(approach.x, approach.y);
    const approachIsReachable = !!approachTile && movement.getReachSteps(
      movement.getSettlerReach(settler), approachTile.gx, approachTile.gy
    ) >= 0;
    const day = GAME_CONFIG.daytime;
    game.dayTime = day.morning + day.day + day.evening + day.night / 2;
    game.nightId = 1;
    game.waveTimer = 99999;
    stock.torches = 0;
    settler.torchInHand = true;
    settler.torchNight = 1;
    settler.torchReturnStorage = { x: townHall.x, y: townHall.y };
    const tick = { dt: 1 / 60, isWaveActive: false, markedResources: [], resourceKind: new Map() };
    for (let i = 0; i < 1200 && settler.torchInHand; i++) {
      game.pathTick++;
      returnNightTorch(settler, tick);
    }
    return {
      firstIsReachable,
      approachIsReachable,
      returned: !settler.torchInHand,
      stock: stock.torches
    };
  });
  expect(result).toEqual({ firstIsReachable: false, approachIsReachable: true, returned: true, stock: 1 });
  expect(errors).toEqual([]);
});
