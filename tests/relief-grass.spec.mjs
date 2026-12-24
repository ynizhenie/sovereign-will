import { test, expect, openGame } from './helpers.mjs';

test('grass reserved for relief is skipped automatically, but remains available when marked', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  const result = await page.evaluate(async () => {
    const [{ createSettlerTick, relieve }, { pickResourceToHarvest }] = await Promise.all([
      import('/js/domains/colony/settlers/settlers.behaviours.js'),
      import('/js/domains/economy/gathering/gathering.behaviours.js')
    ]);
    window.sim.start('relief-grass-gather-reservation');
    window.sim.helpers.clearResources();
    const worker = window.sim.helpers.makeSettler(1, townHall.x, townHall.y);
    game.settlers = [worker];
    worker.needsRelief = true;

    let grass = null;
    let tick = null;
    for (let radius = 5; radius <= 12 && !grass; radius++) {
      for (let dx = -radius; dx <= radius && !grass; dx++) {
        for (let dy = -radius; dy <= radius && !grass; dy++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue;
          const x = townHall.x + dx * TILE_SIZE;
          const y = townHall.y + dy * TILE_SIZE;
          if (!inTerritory(x, y)) continue;
          const candidate = { x, y, hp: 3, maxHp: 3, priority: 0 };
          grassList.length = 0;
          grassList.push(candidate);
          resetTileIndex();
          worker.reliefSpot = null;
          worker.reliefGrass = null;
          worker.reliefGrassUntilTick = 0;
          worker.reliefTimer = 0;
          worker.reliefWalk = 0;
          worker.reliefTries = 0;
          worker.reliefAvoid = null;
          tick = createSettlerTick(1 / 60);
          relieve(worker, tick);
          if (worker.reliefGrass?.x === x && worker.reliefGrass?.y === y) grass = candidate;
        }
      }
    }
    if (!grass) throw new Error('Could not find a reachable grass tuft for relief');

    const reservedDuringRelief = tick.reliefGrassReservations.has(grass);
    worker.x = worker.reliefSpot.x;
    worker.y = worker.reliefSpot.y;
    worker.reliefTimer = GAME_CONFIG.relief.seconds - 1 / 60;
    relieve(worker, tick);
    tick = createSettlerTick(1 / 60);
    const reservedAfterRelief = tick.reliefGrassReservations.has(grass);
    const automaticBlocked = pickResourceToHarvest(worker, tick) !== grass;

    grass.priority = 1;
    worker.pickedRes = null;
    worker.markTarget = null;
    game.pathTick += 10;
    tick = createSettlerTick(1 / 60);
    const manualAllowed = pickResourceToHarvest(worker, tick) === grass;

    grass.priority = 0;
    worker.pickedRes = null;
    worker.markTarget = null;
    worker.reliefGrassUntilTick = game.pathTick;
    game.pathTick += 10;
    tick = createSettlerTick(1 / 60);
    const automaticAfterExpiry = pickResourceToHarvest(worker, tick) === grass;
    return { reservedDuringRelief, reservedAfterRelief, automaticBlocked, manualAllowed, automaticAfterExpiry };
  });
  expect(result).toEqual({
    reservedDuringRelief: true, reservedAfterRelief: true, automaticBlocked: true,
    manualAllowed: true, automaticAfterExpiry: true
  });
  expect(errors).toEqual([]);
});

test('relief avoids grass in an active ruin golem guard zone', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  const result = await page.evaluate(async () => {
    const { findReliefSpot } = await import('/js/domains/colony/settlers/settlers.behaviours.js');
    window.sim.start('relief-active-golem');
    window.sim.helpers.clearResources();
    const settler = window.sim.helpers.makeSettler(1, townHall.x, townHall.y);
    const home = { x: townHall.x + 300, y: townHall.y };
    game.enemies = [{
      ancientStoneGolem: true,
      golemActive: true,
      golemHome: home
    }];
    game.grassList = [
      { x: home.x + 20, y: home.y, hp: 3, maxHp: 3 },
      { x: townHall.x + 500, y: townHall.y + 300, hp: 3, maxHp: 3 }
    ];
    resetTileIndex();
    const spot = findReliefSpot(settler, { reliefGrassReservations: new Set() });
    const radius = GAME_CONFIG.ruins.golem.activationRadiusTiles * TILE_SIZE;
    return {
      outsideGuard: Math.hypot(spot.x - home.x, spot.y - home.y) > radius,
      choseNearbyGrass: settler.reliefGrass &&
        Math.hypot(settler.reliefGrass.x - home.x, settler.reliefGrass.y - home.y) <= radius
    };
  });
  expect(result).toEqual({ outsideGuard: true, choseNearbyGrass: false });
  expect(errors).toEqual([]);
});
