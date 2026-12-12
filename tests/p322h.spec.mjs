import { test, expect } from './helpers.mjs';
import { openGame } from './helpers.mjs';

// #322: a settler's search for a way that isn't there stops after a while and goes as near as it came

test('a way to a walled-in tile comes out short of it, quickly; a way that is there is whole (#322)', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  const r = await page.evaluate(() => {
    isPaused = true;
    window.sim.helpers.clearResources();
    resetTileIndex();
    const hall = getGridPos(townHall.x, townHall.y);
    const at = (gx, gy) => ({ x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 });
    const start = at(hall.gx + 3, hall.gy + 4);
    const walled = at(hall.gx + 40, hall.gy + 40);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if (dx || dy) naturalRocks.push(at(hall.gx + 40 + dx, hall.gy + 40 + dy));
    resetTileIndex();
    const open = at(hall.gx + 30, hall.gy + 5);
    const wayOpen = findPathAStar(start.x, start.y, open.x, open.y, false).path;
    const wayWalled = findPathAStar(start.x, start.y, walled.x, walled.y, false).path;
    const last = wayWalled[wayWalled.length - 1];
    const lastTile = last ? getGridPos(last.x, last.y) : null;
    return {
      openEnds: wayOpen.length > 0 && Math.hypot(wayOpen[wayOpen.length - 1].x - open.x, wayOpen[wayOpen.length - 1].y - open.y) < 1,
      walledGoes: wayWalled.length > 0,
      walledNear: !!lastTile && Math.hypot(lastTile.gx - (hall.gx + 40), lastTile.gy - (hall.gy + 40)) < 4
    };
  });
  expect(r).toEqual({ openEnds: true, walledGoes: true, walledNear: true });
  expect(errors).toEqual([]);
});

test('a path to a blocked target ends at a reachable neighboring tile', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  const result = await page.evaluate(() => {
    isPaused = true;
    window.sim.helpers.clearResources();
    resetTileIndex();
    const hall = getGridPos(townHall.x, townHall.y);
    const target = { x: (hall.gx + 12) * TILE_SIZE + 15, y: (hall.gy + 10) * TILE_SIZE + 15 };
    const start = { x: target.x - TILE_SIZE * 3, y: target.y };
    trees.push({ ...target, hp: 3, maxHp: 3, isGrowing: false });
    resetTileIndex();
    const paths = [findPathAStar(start.x, start.y, target.x, target.y),
      findPathAStar(start.x, start.y, target.x, target.y, true)];
    const blockedTargetPaths = paths.map(result => {
      const last = result.path.at(-1);
      if (!last) return { found: false, targetTile: false, walkable: false };
      const tile = getGridPos(last.x, last.y);
      const targetTile = getGridPos(target.x, target.y);
      return {
        found: result.path.length > 0,
        targetTile: tile.gx === targetTile.gx && tile.gy === targetTile.gy,
        walkable: !isTileBlockedForSettler(tile.gx, tile.gy)
      };
    });
    trees.length = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (dx || dy) naturalRocks.push({ x: target.x + dx * TILE_SIZE, y: target.y + dy * TILE_SIZE });
    }
    resetTileIndex();
    const trappedPath = findPathAStar(start.x, start.y, target.x, target.y);
    const last = trappedPath.path.at(-1);
    const lastTile = last && getGridPos(last.x, last.y);
    return {
      blockedTargetPaths,
      blockedInPlace: blockedTargetPaths.every(path => path.found && !path.targetTile && path.walkable),
      trappedTarget: {
        reached: trappedPath.reached,
        hasNearestPoint: !!lastTile && Math.hypot(lastTile.gx - getGridPos(target.x, target.y).gx,
          lastTile.gy - getGridPos(target.x, target.y).gy) < 4,
        walkable: !!lastTile && !isTileBlockedForSettler(lastTile.gx, lastTile.gy)
      }
    };
  });
  expect(result.blockedInPlace).toBe(true);
  expect(result.trappedTarget).toEqual({ reached: false, hasNearestPoint: true, walkable: true });
  expect(errors).toEqual([]);
});

test('unreachable cells reject construction and zone marks', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  const result = await page.evaluate(() => {
    isPaused = true;
    window.sim.helpers.clearResources();
    const hall = getGridPos(townHall.x, townHall.y);
    const target = window.sim.helpers.tileCenter(hall.gx + 4, hall.gy + 1);
    const targetTile = getGridPos(target.x, target.y);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (dx || dy) naturalRocks.push({
        x: (targetTile.gx + dx) * TILE_SIZE + 15,
        y: (targetTile.gy + dy) * TILE_SIZE + 15
      });
    }
    resetTileIndex();
    const tap = () => { mouse.x = target.x; mouse.y = target.y; handleCanvasClick(); };
    setMode('wall_wood'); tap();
    const constructionRejected = blueprints.length === 0;
    setMode('zone_path'); tap();
    return { constructionRejected, zoneRejected: pathZones.length === 0 };
  });
  expect(result).toEqual({ constructionRejected: true, zoneRejected: true });
  expect(errors).toEqual([]);
});

test('movement reaches the accessible tile beside a blocked target', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  const result = await page.evaluate(async () => {
    isPaused = true;
    window.sim.helpers.clearResources();
    const { makeSettler } = window.sim.helpers;
    const { moveEntityTowards } = await import('/js/engine/movement/index.js');
    resetTileIndex();
    const hall = getGridPos(townHall.x, townHall.y);
    const target = { x: (hall.gx + 12) * TILE_SIZE + 15, y: (hall.gy + 10) * TILE_SIZE + 15 };
    const start = { x: target.x - TILE_SIZE * 3, y: target.y };
    trees.push({ ...target, hp: 3, maxHp: 3, isGrowing: false });
    resetTileIndex();
    const approach = findPathAStar(start.x, start.y, target.x, target.y).path.at(-1);
    if (!approach) throw new Error('No reachable approach tile was found');
    const settler = makeSettler(903, start.x, start.y);
    game.settlers.length = 0;
    game.settlers.push(settler);
    for (let i = 0; i < 180; i++) {
      game.pathTick++;
      moveEntityTowards(settler, target.x, target.y, settler.speed, false, 1 / 60);
    }
    return {
      atApproach: Math.hypot(settler.x - approach.x, settler.y - approach.y) < 1,
      distanceToTarget: Math.hypot(settler.x - target.x, settler.y - target.y)
    };
  });
  expect(result.atApproach).toBe(true);
  expect(result.distanceToTarget).toBeLessThanOrEqual(30);
  expect(errors).toEqual([]);
});

test('movement does not snap to an unreachable target surrounded by rocks', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  const result = await page.evaluate(async () => {
    isPaused = true;
    window.sim.helpers.clearResources();
    const { makeSettler } = window.sim.helpers;
    const { moveEntityTowards } = await import('/js/engine/movement/index.js');
    resetTileIndex();
    const hall = getGridPos(townHall.x, townHall.y);
    const target = { x: (hall.gx + 12) * TILE_SIZE + 15, y: (hall.gy + 10) * TILE_SIZE + 15 };
    const start = { x: target.x - TILE_SIZE * 3, y: target.y };
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (dx || dy) naturalRocks.push({ x: target.x + dx * TILE_SIZE, y: target.y + dy * TILE_SIZE });
    }
    resetTileIndex();
    const results = [];
    for (const smooth of [false, true]) {
      const settler = makeSettler(904 + Number(smooth), start.x, start.y);
      game.settlers.length = 0;
      game.settlers.push(settler);
      for (let i = 0; i < 180; i++) {
        game.pathTick++;
        moveEntityTowards(settler, target.x, target.y, settler.speed, false, 1 / 60, smooth);
      }
      results.push({
        distanceToTarget: Math.hypot(settler.x - target.x, settler.y - target.y),
        insideTargetTile: getGridPos(settler.x, settler.y).gx === getGridPos(target.x, target.y).gx &&
          getGridPos(settler.x, settler.y).gy === getGridPos(target.x, target.y).gy
      });
    }
    return results;
  });
  for (const movement of result) {
    expect(movement.distanceToTarget).toBeGreaterThan(30);
    expect(movement.insideTargetTile).toBe(false);
  }
  expect(errors).toEqual([]);
});
