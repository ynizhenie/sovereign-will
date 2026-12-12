import { test, expect } from './helpers.mjs';
import { openGame, sim } from './helpers.mjs';

// The friend's batch of fixes (#279), part B: the raid, the cards, the enemies
test('a wave gathers where it came in before it attacks, and a big one has a commander giving orders (#279, 44, 45)', async ({ page }) => {
  await openGame(page);
  const r = await sim(page, 'waveMusters', { seed: 'muster-2' }); // (#417: on 'muster' the wave drew no fighter to command it)
  expect(r.size).toBeGreaterThanOrEqual(6);
  expect(r.early).toBeGreaterThan(30); // staging at the outer edge of the enemy camp
  expect(r.later).toBeGreaterThan(150); // (then off)
  expect(r.captain).toBe(true);
  expect(r.ordered).toBeGreaterThan(0);
});

test('scouts between waves walk the red band, aren\'t enemies; pointed at, one is hunted and runs off (#279, 23)', async ({ page }) => {
  await openGame(page);
  const r = await sim(page, 'scoutsBetweenWaves', {});
  expect(r).toEqual({ count: 1, inBand: true, notEnemy: true, hunted: true, stays: true, goneOff: true });
});

test('one persistent enemy camp stays on the main map (#255)', async ({ page }) => {
  await openGame(page);
  const r = await sim(page, 'campLayouts', {});
  expect(r).toMatchObject({ same: true, campExists: true, sameWorld: true, outpost: 1, campfires: 1 });
  expect(['square', 'broken', 'open', 'stone']).toContain(r.layout);
  expect(r.structureType).toBe('tent');
  expect(r.structureCount).toBeGreaterThanOrEqual(2);
  expect(r.homes).toHaveLength(r.structureCount);
  expect(r.homes.every(type => type === 'tent')).toBe(true);
  expect(r.guards).toBeGreaterThan(0);
});

test('preparation does not start the tent assault or enemy attacks; both begin with the wave', async ({ page }) => {
  const errors = await openGame(page);
  const r = await sim(page, 'wavePreparationTiming', {});
  expect(r).toEqual({
    prepTentAssault: false,
    tentHeldFire: true,
    tentFiredAfterStart: true,
    enemyHeldFire: true,
    enemyAttackedAfterStart: true,
    tentAssaultAfterStart: true
  });
  expect(errors).toEqual([]);
});

test('wave enemies path around player territory while moving to their preparation positions', async ({ page }) => {
  const errors = await openGame(page);
  expect(await sim(page, 'wavePreparationPathAvoidsPlayerTerritory', {})).toEqual({
    enteredPlayerZone: false, movedTowardTarget: true, stayedOutDuringPreparation: true
  });
  expect(errors).toEqual([]);
});

test('a camp guard patrols around natural rocks without entering the player zone', async ({ page }) => {
  const errors = await openGame(page);
  const result = await sim(page, 'campGuardPatrolRockRoute', {});
  expect(result.guards).toBeGreaterThan(0);
  expect(result.pathCrossesPlayerZone).toBe(true);
  expect(result.enteredPlayerZone).toBe(false);
  expect(errors).toEqual([]);
});

test('wave builders start their tent or grave near the rally when the wave begins', async ({ page }) => {
  const errors = await openGame(page);
  const results = await sim(page, 'waveBuilderStartsNearRally', {});
  expect(results).toHaveLength(4);
  for (const result of results) {
    expect(result.siteNearRally).toBe(true);
    expect(result.beganBuilding, JSON.stringify(result)).toBe(true);
    expect(result.siteRemainsOutsidePlayerZone).toBe(true);
  }
  expect(errors).toEqual([]);
});

test('wave enemies spawn at their camp and stage outside both territories', async ({ page }) => {
  await openGame(page);
  const r = await sim(page, 'waveMustersOutsideCamp', {});
  expect(r.count).toBeGreaterThan(0);
  expect(r.spawnAtCamp).toBe(true);
  expect(r.stagingOutsideCamp).toBe(true);
  expect(r.stagingOutsidePlayerBase).toBe(true);
  expect(r.preparationKeepsEnemiesOut).toBe(true);
});

test('wave enemies stage outside the player boundary on the camp-facing side before attacking', async ({ page }) => {
  const errors = await openGame(page);
  const r = await sim(page, 'waveStagesAtPlayerBoundary', {});
  expect(r).toEqual({
    spawnedAtCamp: true,
    preparationStage: 'march',
    stagingAtBoundary: true,
    stagingOnCampSide: true,
    previousWaveUnaffected: true,
    buildersNearStaging: true,
    blockedMusterAvoided: true,
    allTargetsReachable: true,
    allHaveSafeRoutes: true,
    allTargetsOutsidePlayerZone: true,
    enteredPlayerZone: false
  });
  expect(errors).toEqual([]);
});

test('enemy camps leave beach sand intact', async ({ page }) => {
  await openGame(page);
  expect(await sim(page, 'campPreservesBeach', {})).toEqual({ campCreated: true, sandPreserved: true });
});

test('waves still spawn and stage when the interval is 30 seconds or less', async ({ page }) => {
  const errors = await openGame(page);
  const results = await sim(page, 'shortWaveIntervals', {});
  expect(results).toHaveLength(2);
  for (const result of results) {
    expect(result.spawnedBeforeStart).toBeGreaterThan(0);
    expect(result.waveStarted).toBe(true);
    expect(result.waveEnemiesRemain).toBe(true);
  }
  expect(errors).toEqual([]);
});

test('wave builders construct and activate faction-specific spawners when the wave starts', async ({ page }) => {
  const errors = await openGame(page);
  expect(await sim(page, 'waveStructuresSpawnUnits', {})).toEqual([
    { faction: 'humans', spawner: 'tent', expectedSpawner: 'tent', spawnedUnit: true },
    { faction: 'undead', spawner: 'grave', expectedSpawner: 'grave', spawnedUnit: true }
  ]);
  expect(errors).toEqual([]);
});

test('enemy spawner sites do not overlap enemies', async ({ page }) => {
  const errors = await openGame(page);
  const result = await page.evaluate(() => {
    const { tileCenter, clearResources } = window.sim.helpers;
    sides.enemy.faction = 'humans';
    game.mapSettings = { cols: 128, rows: 128 };
    window.sim.start('enemy-spawner-clearance');
    clearResources();
    game.enemyCamp = null;
    game.enemyCamps = [];
    game.enemyTents = [];
    game.enemyTentBlueprints = [];
    game.enemies = [];
    const hall = getGridPos(townHall.x, townHall.y);
    const builder = createConfiguredEnemy(tileCenter(hall.gx + 25, hall.gy + 20), 'raider');
    game.enemies.push(builder);
    const site = getNearbyEnemyTentSite(builder);
    const siteAvoidsBuilder = !!site && Math.hypot(site.x - builder.x, site.y - builder.y) >= 22;
    const siteIsFree = !!site && isSpawnSpotFree(site.x, site.y);
    if (site) {
      builder.buildTarget = site;
      for (let frame = 0; frame < 60 * 15 && !game.enemyTents.some(tent => tent.x === site.x && tent.y === site.y); frame++) {
        game.pathTick++;
        tickEnemy(builder, 1 / 60);
      }
    }
    const spawner = site && game.enemyTents.find(tent => tent.x === site.x && tent.y === site.y);
    const buildClearance = spawner && Math.hypot(spawner.x - builder.x, spawner.y - builder.y) >= 22;
    const beforeLeaving = spawner && Math.hypot(spawner.x - builder.x, spawner.y - builder.y);
    for (let frame = 0; frame < 60 * 2 && spawner; frame++) {
      game.pathTick++;
      tickEnemy(builder, 1 / 60);
    }
    return {
      foundSite: !!site,
      siteAvoidsBuilder,
      siteIsFree,
      builtSpawner: !!spawner,
      buildClearance,
      builderLeavesSpawner: !!spawner && Math.hypot(spawner.x - builder.x, spawner.y - builder.y) > beforeLeaving + 10
    };
  });
  expect(result).toEqual({
    foundSite: true, siteAvoidsBuilder: true, siteIsFree: true, builtSpawner: true,
    buildClearance: true, builderLeavesSpawner: true
  });
  expect(errors).toEqual([]);
});

test('waves arrive by raft when no enemy camp exists', async ({ page }) => {
  await openGame(page);
  const r = await sim(page, 'wavesArriveByRaftWithoutCamp', {});
  expect(r).toEqual({ noImmediateEnemies: true, raftUnits: 3, allWaveEnemies: true });
});

test('raft waves land on clear, non-overlapping tiles', async ({ page }) => {
  const errors = await openGame(page);
  const result = await sim(page, 'raftLandingsStayClearAndSeparate', {});
  expect(result.raftCount).toBeGreaterThan(1);
  expect(result.noOverlappingLandings).toBe(true);
  expect(result.clearOfObstacles).toBe(true);
  expect(errors).toEqual([]);
});

test('a raft-wave builder clears a blocking palm before building its tent or grave', async ({ page }) => {
  const errors = await openGame(page);
  expect(await sim(page, 'raftWaveBuilderBreaksPalm', {})).toEqual({
    palmCleared: true,
    tentBuilt: true,
    builderCrossedObstacle: true
  });
  expect(errors).toEqual([]);
});

test('raft waves sail from beyond the map, land, leave, and stage outside the base on the arrival side', async ({ page }) => {
  const errors = await openGame(page);
  const r = await sim(page, 'raftWavePreparation', {});
  expect(r).toMatchObject({
    raftsStartedOutside: true,
    raftsDeparting: true,
    raftsGone: true,
    preparationStage: 'march',
    stagedAtBoundary: true,
    stagedOnArrivalSide: true,
    safeLandingSlots: true,
    landedOnSafeTiles: true,
    movedTowardMuster: true,
    enteredPlayerZone: false
  });
  expect(r.landed).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('raft waves skip preparation and arrive at wave start when only the player zone is reachable', async ({ page }) => {
  const errors = await openGame(page);
  expect(await sim(page, 'raftRushWhenOnlyLandingIsInside', {})).toEqual({
    preparationSkipped: true,
    landingInsideZone: true,
    waitedForWaveStart: true,
    arrivedAtWaveStart: true
  });
  expect(errors).toEqual([]);
});

test('raft landing stays on the player-reachable side of a ruin-wall barrier', async ({ page }) => {
  const errors = await openGame(page);
  const result = await page.evaluate(async () => {
    mapSettings = { cols: 128, rows: 128 };
    window.sim.start('raft-landing-ruin-barrier');
    for (const list of ['waterTiles', 'naturalRocks', 'trees', 'cacti', 'boulders', 'ironOres',
      'coalOres', 'buildings', 'enemyTents', 'enemyCamps', 'enemies', 'enemyRafts']) game[list] = [];
    game.enemyCamp = null;
    game.enemyTentBlueprints = [];
    const hall = getGridPos(townHall.x, townHall.y);
    const wallX = hall.gx + 8;
    game.ruinWalls = Array.from({ length: game.ROWS }, (_, gy) => ({ x: wallX * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 }));
    resetTileIndex();
    game.waveNum = 1;
    startNextWave();
    const { getEnemyReach, isTileBlockedForEnemyStrict } = await import('/js/engine/movement/index.js');
    const reachable = getEnemyReach();
    const landings = game.enemyRafts.flatMap(raft => raft.landingSlots || []);
    const onReachableGround = point => {
      const tile = getGridPos(point.x, point.y);
      return reachable[tile.gy * game.COLS + tile.gx] === 1 && !isTileBlockedForEnemyStrict(tile.gx, tile.gy);
    };
    return {
      wallBlocksRoute: reachable[hall.gy * game.COLS + wallX] === 0,
      eastSideDisconnected: reachable[hall.gy * game.COLS + wallX + 2] === 0,
      landingCount: landings.length,
      allLandingsReachable: landings.every(onReachableGround),
      allLandingsBeforeBarrier: landings.every(point => getGridPos(point.x, point.y).gx < wallX)
    };
  });
  expect(result.wallBlocksRoute).toBe(true);
  expect(result.eastSideDisconnected).toBe(true);
  expect(result.landingCount).toBeGreaterThan(0);
  expect(result.allLandingsReachable).toBe(true);
  expect(result.allLandingsBeforeBarrier).toBe(true);
  expect(errors).toEqual([]);
});

test('demon waves emerge beside a blocked camp portal on a reachable tile', async ({ page }) => {
  const errors = await openGame(page);
  const result = await page.evaluate(async () => {
    mapSettings = { cols: 128, rows: 128 };
    window.sim.start('blocked-camp-portal-spawn');
    sides.enemy.faction = 'demons';
    for (const list of ['waterTiles', 'naturalRocks', 'ruinWalls', 'trees', 'cacti', 'boulders',
      'ironOres', 'coalOres', 'buildings', 'enemies']) game[list] = [];
    const grid = getGridPos(townHall.x + 12 * TILE_SIZE, townHall.y);
    const portal = { x: grid.gx * TILE_SIZE + 15, y: grid.gy * TILE_SIZE + 15, portal: true, campStructure: true };
    game.enemyTents = [portal];
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      game.naturalRocks.push({ x: portal.x + dx * TILE_SIZE, y: portal.y + dy * TILE_SIZE });
    }
    resetTileIndex();
    const { getWaveSpawnPos } = await import('/js/domains/conflict/waves/waves.rules.js');
    const spawn = getWaveSpawnPos(portal);
    const tile = getGridPos(spawn.x, spawn.y);
    const { getEnemyReach, isTileBlockedForEnemyStrict } = await import('/js/engine/movement/index.js');
    return {
      blocked: isTileBlockedForEnemyStrict(tile.gx, tile.gy),
      reachable: getEnemyReach()[tile.gy * game.COLS + tile.gx] === 1,
      distance: Math.hypot(spawn.x - portal.x, spawn.y - portal.y)
    };
  });
  expect(result.blocked).toBe(false);
  expect(result.reachable).toBe(true);
  expect(result.distance).toBeGreaterThan(0);
  expect(result.distance).toBeLessThanOrEqual(4 * 30 * Math.SQRT2);
  expect(errors).toEqual([]);
});

test('a tent summons its group on nearby free tiles when its own tile is blocked', async ({ page }) => {
  const errors = await openGame(page);
  const result = await page.evaluate(async () => {
    mapSettings = { cols: 128, rows: 128 };
    window.sim.start('blocked-wave-tent-spawn');
    for (const list of ['waterTiles', 'naturalRocks', 'ruinWalls', 'trees', 'cacti', 'boulders',
      'ironOres', 'coalOres', 'buildings', 'enemies']) game[list] = [];
    game.enemyCamp = null;
    game.enemyCamps = [];
    const grid = getGridPos(townHall.x + 12 * TILE_SIZE, townHall.y);
    const tent = { x: grid.gx * TILE_SIZE + 15, y: grid.gy * TILE_SIZE + 15,
      waveActive: true, summonsLeft: 1, summonTimer: 0, summonWave: 2 };
    game.enemyTents = [tent];
    game.naturalRocks.push({ x: tent.x, y: tent.y });
    game.waveNum = 2;
    game.wavePreparation = null;
    resetTileIndex();
    const { tickEnemyTents } = await import('/js/domains/conflict/waves/waves.rules.js');
    const { getEnemyReach, isTileBlockedForEnemyStrict } = await import('/js/engine/movement/index.js');
    tickEnemyTents(GAME_CONFIG.enemyTents.summonInterval + 0.1);
    return {
      count: game.enemies.length,
      remaining: tent.summonsLeft,
      allReachableAndClear: game.enemies.every(enemy => {
        const tile = getGridPos(enemy.x, enemy.y);
        return !isTileBlockedForEnemyStrict(tile.gx, tile.gy) &&
          getEnemyReach()[tile.gy * game.COLS + tile.gx] === 1;
      }),
      allNearTent: game.enemies.every(enemy => Math.hypot(enemy.x - tent.x, enemy.y - tent.y) <= 4 * TILE_SIZE)
    };
  });
  expect(result.count).toBeGreaterThan(0);
  expect(result.remaining).toBe(0);
  expect(result.allReachableAndClear).toBe(true);
  expect(result.allNearTent).toBe(true);
  expect(errors).toEqual([]);
});

test('a demon wave crosses from its camp portal to a persistent, hostile portal at the colony edge', async ({ page }) => {
  const errors = await openGame(page);
  const r = await sim(page, 'demonCampWavePortals', {});
  expect(r).toEqual({
    preparedAtCamp: true, stayedAtCamp: true, exitAtColonyEdge: true,
    sourceRemoved: true, exitRemains: true, exitSpawnsUnits: true, soldierCanDamageExit: true,
    emerged: true, prepCleared: true
  });
  expect(errors).toEqual([]);
});

test('demons without an enemy camp do not prepare a portal wave before it starts', async ({ page }) => {
  const errors = await openGame(page);
  const r = await sim(page, 'demonWaveWithoutCamp', {});
  expect(r).toEqual({
    noCampPreparation: true,
    waveStartsNormally: true,
    enemiesSpawnAfterStart: true,
    portalOpenedAfterStart: true
  });
  expect(errors).toEqual([]);
});

test('a wave tent blueprint appears only once its builder starts construction', async ({ page }) => {
  const errors = await openGame(page);
  expect(await sim(page, 'tentBlueprintAppearsOnArrival', {})).toEqual({
    hiddenUntilArrival: true, shownWhenBuilding: true, startedProgress: true,
    builderAnimating: true, blueprintTileDrawn: true
  });
  expect(errors).toEqual([]);
});

test('wave tent builders choose sites within three tiles of the player territory', async ({ page }) => {
  const errors = await openGame(page);
  const r = await sim(page, 'waveTentSitesNearPlayerTerritory', {});
  expect(r.builders).toBeGreaterThan(0);
  expect(r).toMatchObject({
    allNearPlayerTerritory: true,
    allOutsidePlayerTerritory: true,
    allOutsideCamp: true
  });
  expect(errors).toEqual([]);
});

test('enemy camp guards use faction camp chatter instead of civilian idle chatter', async ({ page }) => {
  await openGame(page);
  const r = await sim(page, 'enemyCampVoicePhrases', {});
  expect(r.camp.length).toBeGreaterThan(0);
  expect(r.camp).not.toContain('Работа есть?');
  expect(r.camp).not.toEqual(r.idle);
});

test('a scout sent from the town hall returns safely; the camp stays (#255)', async ({ page }) => {
  const errors = await openGame(page);
  const r = await sim(page, 'scoutTheCamp', {});
  expect(r).toMatchObject({
    sent: true, looked: true, outsideDuringLook: true, guardsPassiveBeforeThreat: true, guardChased: true, timerAdvanced: true,
    campStays: true, phase: null, raidActive: false
  });
  expect(errors).toEqual([]);
});

test('the town hall offers a raid and a scout for the persistent camp (#255)', async ({ page }) => {
  await openGame(page);
  await sim(page, 'campOpens', {});
  await page.evaluate(() => openHallCard());
  await expect(page.locator('#hall-raids')).toContainText('Отправить в набег'); // (the raids' own group)
  await expect(page.locator('#hall-raids')).toContainText('Отправить разведчика');
});
