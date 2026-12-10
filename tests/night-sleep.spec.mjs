import { test, expect } from './helpers.mjs';
import { openGame, sim } from './helpers.mjs';

test('a settler sleeps within one tile of its shelter, avoiding an apple tree', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  const result = await page.evaluate(() => {
    document.getElementById('seed-input').value = 'sleep-spot-apple';
    applySeedFromUI();
    resetGame();
    gameStarted = true;
    isPaused = false;
    document.getElementById('main-menu').style.display = 'none';
    window.sim.helpers.clearResources();
    buildings = [];
    settlers = [];
    waveTimer = 999;
    const tent = window.sim.helpers.placeBuilding('tent', townHall.x + TILE_SIZE * 6, townHall.y);
    resetTileIndex();
    const s = window.sim.helpers.makeSettler(1, tent.x - TILE_SIZE * 2, tent.y);
    settlers = [s];
    dayTime = GAME_CONFIG.daytime.morning + GAME_CONFIG.daytime.day + GAME_CONFIG.daytime.evening + 5;
    const home = getGridPos(tent.x, tent.y);
    trees.push({ x: (home.gx - 1) * TILE_SIZE + 15, y: home.gy * TILE_SIZE + 15, hp: 3, maxHp: 3, isGrowing: false, apple: true, applesReady: true });
    resetTileIndex();
    const tick = { dt: 1 / 60, isWaveActive: false, markedResources: [], resourceKind: new Map() };
    const step = () => { game.pathTick++; return sleepAtNight(s, tick); };
    step();
    for (let i = 0; i < 900 && !s.asleep; i++) step();
    const spot = s.sleepSpot, tile = spot && getGridPos(spot.x, spot.y);
    return {
      usesTent: s.sleepAt === tent,
      adjacentTile: !!tile && Math.abs(tile.gx - home.gx) <= 1 && Math.abs(tile.gy - home.gy) <= 1 && (tile.gx !== home.gx || tile.gy !== home.gy),
      open: !!tile && !isTileBlockedForSettler(tile.gx, tile.gy),
      asleep: !!s.asleep
    };
  });
  expect(result).toEqual({ usesTent: true, adjacentTile: true, open: true, asleep: true });
  expect(errors).toEqual([]);
});

test('a settler can sleep when its body cannot get closer to the sleeping spot', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  const result = await page.evaluate(() => {
    window.sim.start('sleep-spot-body-clearance');
    const home = getGridPos(townHall.x, townHall.y);
    const spot = { x: (home.gx + 2) * TILE_SIZE + 15, y: home.gy * TILE_SIZE + 15 };
    const settler = window.sim.helpers.makeSettler(9102, spot.x - 18, spot.y);
    settler.sleepAt = townHall;
    settler.sleepSpot = spot;
    game.settlers = [settler];
    game.waveTimer = 99999;
    dayTime = GAME_CONFIG.daytime.morning + GAME_CONFIG.daytime.day + GAME_CONFIG.daytime.evening + 5;
    const tick = { dt: 1 / 60, isWaveActive: false, markedResources: [], resourceKind: new Map() };
    sleepAtNight(settler, tick);
    return { gap: Math.hypot(settler.x - spot.x, settler.y - spot.y), asleep: !!settler.asleep };
  });
  expect(result).toEqual({ gap: 18, asleep: true });
  expect(errors).toEqual([]);
});

test('fishers work one half of the night each and sleep on the other half', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  const result = await page.evaluate(() => {
    mapSettings = { cols: 64, rows: 64 };
    window.sim.start('fisher-night-shifts');
    game.gameMode = 'endless';
    game.daytimeScale = 1;
    setSideFaction('player', 'humans');
    stock.torches = 0;
    setTerritoryEnabled(false);
    game.enemyCamps = [];
    game.enemyCamp = null;
    game.enemies = [];
    game.enemyTents = [];
    game.waveTimer = 99999;
    const { makeSettler } = window.sim.helpers;
    const first = makeSettler(910, townHall.x, townHall.y, { tool: 'rod' });
    const second = makeSettler(911, townHall.x, townHall.y, { tool: 'rod' });
    first.bait = second.bait = true;
    game.settlers = [first, second];
    game.waterTiles = [{ x: townHall.x + TILE_SIZE * 5, y: townHall.y, isFishing: true, fishCount: 4 }];
    markFishingChanged();
    const day = GAME_CONFIG.daytime, nightStart = day.morning + day.day + day.evening;
    const tick = { dt: 1 / 60, isWaveActive: false, markedResources: [], resourceKind: new Map() };
    game.dayTime = nightStart + day.night * 0.25;
    sleepAtNight(first, tick);
    sleepAtNight(second, tick);
    const firstHalf = { evenFisherWorks: !first.nightResting, oddFisherRests: second.nightResting };
    game.dayTime = nightStart + day.night * 0.75;
    for (let i = 0; i < 300 && !first.asleep; i++) {
      game.pathTick++;
      sleepAtNight(first, tick);
    }
    sleepAtNight(second, tick);
    return {
      ...firstHalf,
      evenFisherSleepsSecond: first.asleep && first.nightResting,
      oddFisherWorksSecond: !second.nightResting && !second.asleep
    };
  });
  expect(result).toEqual({
    evenFisherWorks: true,
    oddFisherRests: true,
    evenFisherSleepsSecond: true,
    oddFisherWorksSecond: true
  });
  expect(errors).toEqual([]);
});

test('a settler sleeps rather than doing ordinary work when no sleep spot is reachable', async ({ page }) => {
  const errors = await openGame(page);
  expect(await sim(page, 'sleepInsteadOfWorking', {})).toEqual({ asleep: true, treeUntouched: true });
  expect(errors).toEqual([]);
});

test('a soldier on night watch does not leave the post to gather ordinary resources', async ({ page }) => {
  const errors = await openGame(page);
  expect(await sim(page, 'soldierOnWatchDoesNotGather', {})).toEqual({
    guardOnWatch: true,
    restingGuardAsleep: true,
    treeUntouched: true,
    guardNotGathering: true
  });
  expect(errors).toEqual([]);
});

test('a settler with a backpack delivers a partial load before going to sleep at night', async ({ page }) => {
  const errors = await openGame(page);
  expect(await sim(page, 'settlerWithBackpackDeliversPartialLoadBeforeSleeping', {})).toEqual({
    delivered: true,
    asleep: true,
    noLongerRestingAwake: true
  });
  expect(errors).toEqual([]);
});

test('a stone golem elsewhere on the map does not keep settlers awake at night', async ({ page }) => {
  const errors = await openGame(page);
  const result = await page.evaluate(() => {
    mapSettings = { cols: 128, rows: 128 };
    window.sim.start('night-active-stone-golem');
    const golem = game.enemies.find(enemy => enemy.ancientStoneGolem);
    if (!golem) throw new Error('No generated ruin golem');
    const settler = window.sim.helpers.makeSettler(9100, townHall.x + 100, townHall.y);
    settlers = [settler];
    golem.golemActive = true;
    golem.x = townHall.x + 500;
    golem.y = townHall.y;
    game.enemies = [golem];
    waveTimer = 999;
    dayTime = GAME_CONFIG.daytime.morning + GAME_CONFIG.daytime.day + GAME_CONFIG.daytime.evening + 5;
    const tick = { dt: 1 / 60, isWaveActive: false, markedResources: [], resourceKind: new Map() };
    for (let frame = 0; frame < 900 && !settler.asleep; frame++) {
      game.pathTick++;
      sleepAtNight(settler, tick);
    }
    return { asleep: !!settler.asleep };
  });
  expect(result).toEqual({ asleep: true });
  expect(errors).toEqual([]);
});

test('a nearby enemy wakes a sleeper, but a distant enemy does not', async ({ page }) => {
  const errors = await openGame(page);
  const result = await page.evaluate(() => {
    mapSettings = { cols: 128, rows: 128 };
    window.sim.start('night-near-enemy-threat');
    const settler = window.sim.helpers.makeSettler(9101, townHall.x + 100, townHall.y);
    game.settlers = [settler];
    const enemy = { x: settler.x + 500, y: settler.y, hp: 100 };
    game.enemies = [enemy];
    waveTimer = 999;
    dayTime = GAME_CONFIG.daytime.morning + GAME_CONFIG.daytime.day + GAME_CONFIG.daytime.evening + 5;
    const tick = { dt: 1 / 60, isWaveActive: false, markedResources: [], resourceKind: new Map() };
    for (let frame = 0; frame < 900 && !settler.asleep; frame++) {
      game.pathTick++;
      sleepAtNight(settler, tick);
    }
    const sleptWithDistantEnemy = !!settler.asleep;
    enemy.x = settler.x + 100;
    game.pathTick++;
    sleepAtNight(settler, tick);
    return { sleptWithDistantEnemy, wokeForNearbyEnemy: !settler.asleep };
  });
  expect(result).toEqual({ sleptWithDistantEnemy: true, wokeForNearbyEnemy: true });
  expect(errors).toEqual([]);
});

test('a nearby active golem wakes a sleeper within its guard radius', async ({ page }) => {
  const errors = await openGame(page);
  const result = await page.evaluate(() => {
    mapSettings = { cols: 128, rows: 128 };
    window.sim.start('night-near-active-stone-golem');
    const golem = game.enemies.find(enemy => enemy.ancientStoneGolem);
    if (!golem) throw new Error('No generated ruin golem');
    const settler = createSettler('normal', 9102, 1500, 1500);
    settler.asleep = true;
    game.settlers = [settler];
    golem.x = 1530;
    golem.y = 1500;
    golem.golemActive = true;
    golem.attackTarget = settler;
    game.enemies = [golem];
    waveTimer = 999;
    dayTime = GAME_CONFIG.daytime.morning + GAME_CONFIG.daytime.day + GAME_CONFIG.daytime.evening + 5;
    const tick = { dt: 1 / 60, isWaveActive: false, markedResources: [], resourceKind: new Map() };
    game.pathTick++;
    sleepAtNight(settler, tick);
    const awake = !settler.asleep;
    settler.x = golem.x + 40;
    settler.path = [];
    settler.pathTarget = { x: golem.x - 100, y: golem.y };
    damageSettler(settler, 1, golem);
    game.pathTick++;
    tickSettlers(1 / 60);
    return { awake, retaliated: settler.fightTarget === golem };
  });
  expect(result).toEqual({ awake: true, retaliated: true });
  expect(errors).toEqual([]);
});

test('an active golem without an attack target does not keep nearby settlers awake', async ({ page }) => {
  const errors = await openGame(page);
  const result = await page.evaluate(() => {
    mapSettings = { cols: 128, rows: 128 };
    window.sim.start('night-idle-active-stone-golem');
    const golem = game.enemies.find(enemy => enemy.ancientStoneGolem);
    if (!golem) throw new Error('No generated ruin golem');
    const settler = createSettler('normal', 9103, 1500, 1500);
    settler.asleep = true;
    game.settlers = [settler];
    golem.x = settler.x + 30;
    golem.y = settler.y;
    golem.golemActive = true;
    golem.attackTarget = null;
    game.enemies = [golem];
    waveTimer = 999;
    dayTime = GAME_CONFIG.daytime.morning + GAME_CONFIG.daytime.day + GAME_CONFIG.daytime.evening + 5;
    const tick = { dt: 1 / 60, isWaveActive: false, markedResources: [], resourceKind: new Map() };
    game.pathTick++;
    sleepAtNight(settler, tick);
    return { stayedAsleep: !!settler.asleep };
  });
  expect(result).toEqual({ stayedAsleep: true });
  expect(errors).toEqual([]);
});

test('if one shelter is full, a settler uses another; if all are full, it falls back to the town hall', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  const result = await page.evaluate(() => {
    document.getElementById('seed-input').value = 'sleep-shelter-capacity';
    applySeedFromUI();
    resetGame();
    gameStarted = true;
    isPaused = false;
    document.getElementById('main-menu').style.display = 'none';
    window.sim.helpers.clearResources();
    buildings = [];
    settlers = [];
    const near = window.sim.helpers.placeBuilding('tent', townHall.x + TILE_SIZE * 5, townHall.y);
    const far = window.sim.helpers.placeBuilding('tent', townHall.x - TILE_SIZE * 7, townHall.y);
    resetTileIndex();
    const s = window.sim.helpers.makeSettler(100, townHall.x + TILE_SIZE * 3, townHall.y);
    settlers = [s];
    const occupied = (home, idStart) => {
      const g = getGridPos(home.x, home.y);
      return [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]].map(([dx, dy], i) => {
        const o = window.sim.helpers.makeSettler(idStart + i, home.x, home.y);
        o.sleepAt = home;
        o.sleepSpot = { x: (g.gx + dx) * TILE_SIZE + 15, y: (g.gy + dy) * TILE_SIZE + 15 };
        return o;
      });
    };
    settlers.push(...occupied(near, 200));
    dayTime = GAME_CONFIG.daytime.morning + GAME_CONFIG.daytime.day + GAME_CONFIG.daytime.evening + 5;
    const tick = { dt: 1 / 60, isWaveActive: false, markedResources: [], resourceKind: new Map() };
    game.pathTick++;
    sleepAtNight(s, tick);
    const choseOtherShelter = s.sleepAt === far;

    settlers.push(...occupied(far, 300));
    game.pathTick++;
    sleepAtNight(s, tick);
    return { choseOtherShelter, townHallFallback: s.sleepAt === townHall };
  });
  expect(result).toEqual({ choseOtherShelter: true, townHallFallback: true });
  expect(errors).toEqual([]);
});

test('a settler changes its sleep destination when an obstacle appears on the reserved tile', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  const result = await page.evaluate(() => {
    document.getElementById('seed-input').value = 'sleep-spot-reroute';
    applySeedFromUI();
    resetGame();
    gameStarted = true;
    isPaused = false;
    document.getElementById('main-menu').style.display = 'none';
    window.sim.helpers.clearResources();
    buildings = [];
    waveTimer = 999;
    const s = window.sim.helpers.makeSettler(1, townHall.x + 150, townHall.y);
    settlers = [s];
    dayTime = GAME_CONFIG.daytime.morning + GAME_CONFIG.daytime.day + GAME_CONFIG.daytime.evening + 5;
    const tick = { dt: 1 / 60, isWaveActive: false, markedResources: [], resourceKind: new Map() };
    game.pathTick++;
    sleepAtNight(s, tick);
    const previous = { ...s.sleepSpot };
    const tile = getGridPos(previous.x, previous.y);
    trees.push({ x: tile.gx * TILE_SIZE + 15, y: tile.gy * TILE_SIZE + 15, hp: 3, maxHp: 3, isGrowing: false, apple: true, applesReady: true });
    resetTileIndex();
    game.pathTick++;
    sleepAtNight(s, tick);
    const next = s.sleepSpot, nextTile = getGridPos(next.x, next.y);
    return {
      changed: next.x !== previous.x || next.y !== previous.y,
      open: !isTileBlockedForSettler(nextTile.gx, nextTile.gy)
    };
  });
  expect(result).toEqual({ changed: true, open: true });
  expect(errors).toEqual([]);
});

test('a sleeping settler wakes to receive equipment', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  const result = await page.evaluate(() => {
    const s = window.sim.helpers.makeSettler(1, townHall.x, townHall.y);
    s.asleep = true;
    s.targetEquipment = { weapon: 'fist', tool: 'axe', role: 'worker' };
    settlers = [s];
    dayTime = GAME_CONFIG.daytime.morning + GAME_CONFIG.daytime.day + GAME_CONFIG.daytime.evening + 5;
    waveTimer = 999;
    update(1 / 60);
    return { asleep: s.asleep, tool: s.tool, targetEquipment: s.targetEquipment };
  });
  expect(result).toEqual({ asleep: false, tool: 'axe', targetEquipment: null });
  expect(errors).toEqual([]);
});

test('a sleeping settler wakes for a craft order assigned to them', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  const result = await page.evaluate(() => {
    const s = window.sim.helpers.makeSettler(1, townHall.x, townHall.y);
    s.asleep = true;
    settlers = [s];
    game.craftOrders = [{
      key: 'tools:axe', category: 'tools', id: 'axe', crafter: null, for: s,
      stage: 'waitResources', progress: 0, waitFor: { wood: 1 }
    }];
    stock.wood = 0;
    dayTime = GAME_CONFIG.daytime.morning + GAME_CONFIG.daytime.day + GAME_CONFIG.daytime.evening + 5;
    waveTimer = 999;
    update(1 / 60);
    return { asleep: s.asleep, hasOrder: game.craftOrders.some(order => order.for === s) };
  });
  expect(result).toEqual({ asleep: false, hasOrder: true });
  expect(errors).toEqual([]);
});
