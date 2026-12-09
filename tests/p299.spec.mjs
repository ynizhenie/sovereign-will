import { test, expect } from './helpers.mjs';
import { openGame } from './helpers.mjs';

// The friend's #299, step 1: big maps (128, 256, 512) that play smoothly, the base's land, waves from its frontier

test('big maps are made in seconds and start as close as a default one; zoomed out only so far (#299)', async ({ page }) => {
  test.setTimeout(120000);
  const errors = await openGame(page);
  const r = await page.evaluate(() => {
    const out = {};
    for (const size of [128, 256, 512]) {
      mapSettings = { cols: size, rows: size };
      const t = performance.now();
      window.sim.start(`big-${size}`);
      const made = performance.now() - t;
      const close = getViewScale();
      setZoom(0);
      out[size] = { made, close, far: getViewScale(), trees: trees.length, iron: getOreSpawners('iron').length, coal: getOreSpawners('coal').length };
      render();
    }
    mapSettings = { cols: 40, rows: 40 }; window.sim.start('big-40');
    out.small = getViewScale();
    return out;
  });
  for (const size of [128, 256, 512]) {
    expect(r[size].made).toBeLessThan(15000);
    // as close as a default map's whole (within a little), not the whole big map on the screen
    expect(r[size].close).toBeGreaterThan(r.small * 0.9);
    expect(r[size].far).toBeLessThan(r[size].close);
    expect(r[size].iron).toBeGreaterThanOrEqual(1);
  }
  expect(r[512].iron).toBeGreaterThan(r[128].iron * 4);
  expect(r[512].trees).toBeGreaterThan(r[128].trees * 10);
  // all of a 512 map would be 0.04 a world unit to a pixel: not that far out
  expect(r[512].far).toBeGreaterThan(0.2);
  expect(errors).toEqual([]);
});

test('iron and coal each have 1–3 ore sources in the player start zone (#299)', async ({ page }) => {
  test.setTimeout(120000);
  const errors = await openGame(page);
  const maps = await page.evaluate(() => {
    const results = [];
    for (const size of [40, 128]) {
      for (let i = 0; i < 8; i++) {
        mapSettings = { cols: size, rows: size };
        window.sim.start(`start-ore-${size}-${i}`);
        results.push({
          size,
          savannas: savannaTiles.length,
          iron: getOreSpawners('iron').filter(source => inTerritory(source.x, source.y)).length,
          coal: getOreSpawners('coal').filter(source => inTerritory(source.x, source.y)).length
        });
      }
    }
    mapSettings = { cols: 40, rows: 40 };
    return results;
  });
  for (const map of maps) {
    expect(map.iron, `iron sources on ${map.size}-tile map`).toBeGreaterThanOrEqual(1);
    expect(map.iron, `iron sources on ${map.size}-tile map`).toBeLessThanOrEqual(3);
    expect(map.coal, `coal sources on ${map.size}-tile map`).toBeGreaterThanOrEqual(1);
    expect(map.coal, `coal sources on ${map.size}-tile map`).toBeLessThanOrEqual(3);
    if (map.size === 40) expect(map.savannas).toBe(0);
  }
  expect(errors).toEqual([]);
});

test('ore tiles and sources do not contain grass or sticks (#326)', async ({ page }) => {
  test.setTimeout(120000);
  const errors = await openGame(page);
  const overlap = await page.evaluate(() => {
    let bad = 0;
    for (const size of [40, 128, 256]) {
      mapSettings = { cols: size, rows: size };
      for (let i = 0; i < 3; i++) {
        window.sim.start(`ore-source-clean-${size}-${i}`);
        const oreTiles = new Set([
          ...naturalRocks.filter(rock => rock.oreSpawner).map(rock => `${rock.x},${rock.y}`),
          ...ironOres.map(ore => `${ore.x},${ore.y}`),
          ...coalOres.map(ore => `${ore.x},${ore.y}`)
        ]);
        const waterTilesSet = new Set(waterTiles.map(tile => `${tile.x},${tile.y}`));
        for (const tile of oreTiles) if (waterTilesSet.has(tile)) bad++;
        for (const resource of [...grassList, ...sticks]) {
          if (oreTiles.has(`${resource.x},${resource.y}`)) bad++;
        }
      }
    }
    mapSettings = { cols: 40, rows: 40 };
    return bad;
  });
  expect(overlap).toBe(0);
  expect(errors).toEqual([]);
});

test('ore moved onto water replaces it with sand and keeps its source', async ({ page }) => {
  const errors = await openGame(page);
  const result = await page.evaluate(() => {
    mapSettings = { cols: 40, rows: 40 };
    window.sim.start('ore-water-relocation');
    const spots = [];
    for (let gy = 4; gy < ROWS - 4 && spots.length < 2; gy++) {
      for (let gx = 4; gx < COLS - 4 && spots.length < 2; gx++) {
        const x = gx * TILE_SIZE + 15, y = gy * TILE_SIZE + 15;
        if (isSpawnSpotFree(x, y)) spots.push({ x, y });
      }
    }
    if (spots.length !== 2) throw new Error('Could not find two free ore test tiles');
    const [sourceSpot, oreSpot] = spots;
    const source = { ...sourceSpot, hp: 100, maxHp: 100, oreSpawner: 'iron' };
    naturalRocks.push(source);
    waterTiles.push({ ...sourceSpot }, { ...oreSpot });
    const ore = placeOre('iron', oreSpot, source, true);
    const hasBeach = spot => beachTiles.some(tile => tile.x === spot.x && tile.y === spot.y);
    const hasWater = spot => waterTiles.some(tile => tile.x === spot.x && tile.y === spot.y);
    return {
      sourceRetained: naturalRocks.includes(source),
      sourceWater: hasWater(sourceSpot),
      oreWater: hasWater(oreSpot),
      sourceSand: hasBeach(sourceSpot),
      oreSand: hasBeach(oreSpot),
      linked: ore.oreSpawnerX === source.x && ore.oreSpawnerY === source.y
    };
  });
  expect(result).toEqual({
    sourceRetained: true, sourceWater: false, oreWater: false,
    sourceSand: true, oreSand: true, linked: true
  });
  expect(errors).toEqual([]);
});

test('ore source density scales with the map, guarantees one near the player, and is deterministic', async ({ page }) => {
  test.setTimeout(120000);
  const errors = await openGame(page);
  const result = await page.evaluate(() => {
    GAME_CONFIG.map.ironSpawners = 100;
    GAME_CONFIG.map.coalSpawners = 100;
    GAME_CONFIG.map.orePerSpawner = { min: 4, max: 6 };
    GAME_CONFIG.map.oreSpawnerRadius = 3;
    const sizes = [40, 128, 192, 256];
    const runs = [];
    for (const size of sizes) {
      mapSettings = { cols: size, rows: size };
      window.sim.start('exact-ore-count');
      const first = {
        signature: window.sim.mapSignature(),
        iron: getOreSpawners('iron').length,
        coal: getOreSpawners('coal').length,
        ironInZone: getOreSpawners('iron').filter(source => inTerritory(source.x, source.y)).length,
        coalInZone: getOreSpawners('coal').filter(source => inTerritory(source.x, source.y)).length
      };
      window.sim.start('exact-ore-count');
      const second = {
        signature: window.sim.mapSignature(),
        iron: getOreSpawners('iron').length,
        coal: getOreSpawners('coal').length,
        ironInZone: getOreSpawners('iron').filter(source => inTerritory(source.x, source.y)).length,
        coalInZone: getOreSpawners('coal').filter(source => inTerritory(source.x, source.y)).length
      };
      runs.push({ size, first, second });
    }
    const density = {};
    mapSettings = { cols: 128, rows: 128 };
    GAME_CONFIG.map.ironSpawners = 30;
    GAME_CONFIG.map.coalSpawners = 30;
    window.sim.start('ore-density-default-128');
    const defaultDensity128 = {
      iron: getOreSpawners('iron').length,
      coal: getOreSpawners('coal').length
    };
    mapSettings = { cols: 192, rows: 192 };
    window.sim.start('ore-density-default-192');
    const defaultDensity192 = {
      iron: getOreSpawners('iron').length,
      coal: getOreSpawners('coal').length
    };
    mapSettings = { cols: 128, rows: 128 };
    for (const kind of ['iron', 'coal']) {
      GAME_CONFIG.map.ironSpawners = kind === 'iron' ? 100 : 0;
      GAME_CONFIG.map.coalSpawners = kind === 'coal' ? 100 : 0;
      window.sim.start(`ore-density-${kind}`);
      density[kind] = { full: getOreSpawners(kind).length };
      GAME_CONFIG.map[`${kind}Spawners`] = 50;
      window.sim.start(`ore-density-${kind}`);
      density[kind].half = getOreSpawners(kind).length;
    }
    GAME_CONFIG.map.ironSpawners = 100;
    GAME_CONFIG.map.coalSpawners = 100;
    GAME_CONFIG.map.orePerSpawner = { min: 4, max: 6 };
    GAME_CONFIG.map.oreSpawnerRadius = 3;
    mapSettings = { cols: 40, rows: 40 };
    return { runs, density, defaultDensity128, defaultDensity192 };
  });
  for (const run of result.runs) {
    for (const count of [run.first, run.second]) {
      const bounds = run.size === 40 ? [1, 1] : run.size === 128 ? [7, 15]
        : run.size === 192 ? [23, 34] : [40, 60];
      expect(count.iron, `iron sources on ${run.size}-tile map`).toBeGreaterThanOrEqual(bounds[0]);
      expect(count.iron, `iron sources on ${run.size}-tile map`).toBeLessThanOrEqual(bounds[1]);
      expect(count.coal, `coal sources on ${run.size}-tile map`).toBeGreaterThanOrEqual(bounds[0]);
      expect(count.coal, `coal sources on ${run.size}-tile map`).toBeLessThanOrEqual(bounds[1]);
      expect(count.ironInZone).toBeGreaterThanOrEqual(1);
      expect(count.coalInZone).toBeGreaterThanOrEqual(1);
    }
    expect(run.first.signature).toBe(run.second.signature);
  }
  for (const { full, half } of Object.values(result.density)) {
    expect(full).toBeGreaterThanOrEqual(10);
    expect(full).toBeLessThanOrEqual(15);
    expect(half).toBeGreaterThanOrEqual(5);
    expect(half).toBeLessThanOrEqual(8);
    expect(half).toBe(Math.round(full / 2));
  }
  for (const count of Object.values(result.defaultDensity128)) {
    expect(count).toBeGreaterThanOrEqual(3);
    expect(count).toBeLessThanOrEqual(5);
  }
  for (const count of Object.values(result.defaultDensity192)) {
    expect(count).toBeGreaterThanOrEqual(7);
    expect(count).toBeLessThanOrEqual(10);
  }
  expect(errors).toEqual([]);
});

test('zero ore settings generate neither ore sources nor ore blocks', async ({ page }) => {
  test.setTimeout(120000);
  const errors = await openGame(page);
  const result = await page.evaluate(() => {
    const sizes = [40, 128];
    const counts = [];
    for (const size of sizes) {
      mapSettings = { cols: size, rows: size };
      GAME_CONFIG.map.ironSpawners = 0;
      GAME_CONFIG.map.coalSpawners = 0;
      GAME_CONFIG.map.orePerSpawner = 0;
      GAME_CONFIG.map.oreSpawnerRadius = 0;
      window.sim.start(`zero-ore-${size}`);
      counts.push({
        ironSources: getOreSpawners('iron').length,
        coalSources: getOreSpawners('coal').length,
        ironOres: ironOres.length,
        coalOres: coalOres.length
      });
    }
    GAME_CONFIG.map.ironSpawners = 100;
    GAME_CONFIG.map.coalSpawners = 100;
    GAME_CONFIG.map.orePerSpawner = { min: 4, max: 6 };
    GAME_CONFIG.map.oreSpawnerRadius = 3;
    mapSettings = { cols: 40, rows: 40 };
    return counts;
  });
  expect(result).toEqual([
    { ironSources: 0, coalSources: 0, ironOres: 0, coalOres: 0 },
    { ironSources: 0, coalSources: 0, ironOres: 0, coalOres: 0 }
  ]);
  expect(errors).toEqual([]);
});

test('the base\'s land: automatic work stays local, while buildings expand it (Lima, 12.2026; #299)', async ({ page }) => {
  const errors = await openGame(page);
  const r = await page.evaluate(() => {
    mapSettings = { cols: 256, rows: 256 }; window.sim.start('land');
    const hall = { x: townHall.x, y: townHall.y };
    const inside = inTerritory(hall.x + 19 * TILE_SIZE, hall.y), outside = inTerritory(hall.x + 22 * TILE_SIZE, hall.y);
    // a building near the edge spreads it, a wall too
    const edge = { x: hall.x + 19 * TILE_SIZE, y: hall.y };
    buildings.push({ type: 'wall_wood', x: edge.x, y: edge.y + 60, hp: 50, maxHp: 50 });
    const byWall = inTerritory(edge.x + 4 * TILE_SIZE, edge.y + 60);
    buildings.push({ type: 'warehouse', x: edge.x, y: edge.y, hp: 50, maxHp: 50 });
    const byStore = inTerritory(edge.x + 5 * TILE_SIZE, edge.y);
    // what settlers would work: on the land only, though the map has far more
    const work = getWorkableResources();
    const allOn = work.every(o => inTerritory(o.x, o.y));
    const everything = getHarvestableResources().length;
    return { inside, outside, byWall, byStore, allOn, some: work.length, fewer: work.length < everything / 4 };
  });
  expect(r).toMatchObject({ inside: true, outside: false, byWall: true, byStore: true, allOn: true, fewer: true });
  expect(r.some).toBeGreaterThan(20);
  expect(errors).toEqual([]);
});

test('player marks and buildings can be placed outside the base while automatic gathering stays local (#299)', async ({ page }) => {
  const errors = await openGame(page);
  const r = await page.evaluate(() => {
    mapSettings = { cols: 128, rows: 128 }; window.sim.start('tap-land');
    isPaused = true;
    const tap = (x, y, mode) => { buildMode = mode; mouse.x = x; mouse.y = y; recentNotifications.length = 0; handleCanvasClick(); return recentNotifications.slice(); };
    // Two clear tiles, one inside and one outside the territory.
    const findFreeSpot = inside => {
      for (let gy = 3; gy < ROWS - 3; gy++) for (let gx = 3; gx < COLS - 3; gx++) {
        const x = gx * TILE_SIZE + 15, y = gy * TILE_SIZE + 15;
        if (inTerritory(x, y) === inside && !inEnemyTerritory(x, y) && !isBorderZone(gx, gy) && isBuildLocationAllowed(x, y)) return { x, y };
      }
      throw new Error(`Could not find a free tile ${inside ? 'inside' : 'outside'} the territory`);
    };
    const far = findFreeSpot(false), near = findFreeSpot(true);
    // An unmarked tree past the land is not in the automatic work list.
    const farTree = addMapResource('tree', far.x, far.y), nearTree = addMapResource('tree', near.x, near.y);
    const automaticBefore = getWorkableResources().includes(farTree);
    const saidMark = tap(far.x, far.y, 'interact');
    const markedOutsideWork = getWorkableResources().includes(farTree);
    const farMarked = farTree.priority || 0;
    tap(far.x, far.y, 'interact');
    const automaticAfterUnmark = getWorkableResources().includes(farTree);
    tap(near.x, near.y, 'interact');
    // A free build spot outside the territory, and one inside it.
    addResources(Object.fromEntries(Object.entries(GAME_CONFIG.buildings.warehouse.cost || {})
      .map(([resource, amount]) => [resource, amount * 3])));
    const spot = findFreeSpot(false), home = findFreeSpot(true);
    const saidBuild = tap(spot.x, spot.y, 'warehouse');
    const placedFar = blueprints.length;
    tap(home.x, home.y, 'warehouse');
    // Farm zones remain restricted to the base.
    const saidZone = tap(spot.x + TILE_SIZE, spot.y, 'zone_wheat');
    return {
      automaticBefore, markedOutsideWork, automaticAfterUnmark, farMarked,
      nearMarked: nearTree.priority || 0, placedFar, placedHome: blueprints.length,
      zones: farmZones.length, said: [...saidMark, ...saidBuild, ...saidZone]
    };
  });
  expect(r).toMatchObject({
    automaticBefore: false, markedOutsideWork: true, automaticAfterUnmark: false,
    farMarked: 1, nearMarked: 1, placedFar: 1, placedHome: 2, zones: 0
  });
  expect(r.said.length).toBe(1);
  expect(r.said.join(' ')).toMatch(/базы/);
  expect(errors).toEqual([]);
});

test('waves, scouts and the runaways come and go at the frontier past the base\'s land, not a big map\'s edge; a default map\'s is its edge (#299)', async ({ page }) => {
  const errors = await openGame(page);
  const r = await page.evaluate(() => {
    mapSettings = { cols: 40, rows: 40 }; window.sim.start('front-40');
    let same = true;
    for (let gy = 0; gy < ROWS; gy++) for (let gx = 0; gx < COLS; gx++) if (isOutskirts(gx, gy) !== isBorderZone(gx, gy)) same = false;
    const whole = getFrontier();
    mapSettings = { cols: 256, rows: 256 }; window.sim.start('front-256');
    const f = getFrontier(), land = getTerritoryBox();
    const spots = Array.from({ length: 60 }, () => getRandomBorderPos());
    const inBand = spots.every(p => p.x >= f.x0 && p.x <= f.x1 && p.y >= f.y0 && p.y <= f.y1 && isOutskirts(Math.floor(p.x / TILE_SIZE), Math.floor(p.y / TILE_SIZE)));
    const open = spots.every(p => !isTileBlockedForEnemyStrict(Math.floor(p.x / TILE_SIZE), Math.floor(p.y / TILE_SIZE)));
    const pastLand = spots.every(p => !inTerritory(p.x, p.y));
    // a wave comes and gets to the base
    waveNum = 2; startNextWave();
    window.sim.run(30, { holdWaves: false });
    const closest = Math.min(...enemies.map(en => Math.hypot(en.x - townHall.x, en.y - townHall.y)));
    mapSettings = { cols: 40, rows: 40 };
    return { same, whole, world: [WORLD_WIDTH, WORLD_HEIGHT], inBand, open, pastLand, inside: f.x0 > 0 && f.x1 < 256 * TILE_SIZE, around: f.x0 < land.x0 && f.x1 > land.x1, closest, enemies: enemies.length };
  });
  expect(r.same).toBe(true);
  expect(r.whole).toEqual({ x0: 0, y0: 0, x1: 1200, y1: 1200 });
  expect(r).toMatchObject({ inBand: true, open: true, pastLand: true, inside: true, around: true });
  expect(r.enemies).toBeGreaterThan(0);
  expect(r.closest).toBeLessThan(20 * 30);
  expect(errors).toEqual([]);
});

test('on a big map: walking distances only as far as the frontier; boars far off still wander, by turns; the drawing only of what\'s on the screen (#299)', async ({ page }) => {
  test.setTimeout(60000);
  const errors = await openGame(page);
  const r = await page.evaluate(() => {
    mapSettings = { cols: 256, rows: 256 }; window.sim.start('far-256');
    const f = getFrontierTiles();
    const reach = getSettlerReach({ x: townHall.x, y: townHall.y + 90 });
    let past = 0, within = 0;
    for (let gy = 0; gy < ROWS; gy++) for (let gx = 0; gx < COLS; gx++) {
      if (reach[gy * COLS + gx] < 0) continue;
      if (gx < f.gx0 || gx > f.gx1 || gy < f.gy0 || gy > f.gy1) past++; else within++;
    }
    const F = getFrontier();
    const far = boars.filter(b => b.x < F.x0 - 300 || b.y < F.y0 - 300).slice(0, 20);
    const was = far.map(b => [b.x, b.y]);
    window.sim.run(20);
    const moved = far.filter((b, i) => Math.hypot(b.x - was[i][0], b.y - was[i][1]) > 5).length;
    // panned all over at a few zooms: no errors
    isPaused = true;
    for (const zoom of [0, 1, 99]) { setZoom(zoom); for (const [x, y] of [[0, 0], [WORLD_WIDTH, 0], [WORLD_WIDTH / 2, WORLD_HEIGHT / 2], [WORLD_WIDTH, WORLD_HEIGHT]]) { camera.x = x; camera.y = y; clampCamera(); render(); } }
    mapSettings = { cols: 40, rows: 40 };
    return { past, within, far: far.length, moved };
  });
  expect(r.past).toBe(0);
  expect(r.within).toBeGreaterThan(500);
  expect(r.far).toBeGreaterThan(5);
  expect(r.moved).toBeGreaterThan(r.far / 3);
  expect(errors).toEqual([]);
});

test('a far boar on screen moves and animates at the normal fixed-step rate', async ({ page }) => {
  const errors = await openGame(page);
  const r = await page.evaluate(() => {
    mapSettings = { cols: 256, rows: 256 };
    window.sim.start('visible-far-boar');
    const f = getFrontier();
    const boar = boars.find(b => !b.isCarcass);
    if (!boar) return null;
    boars = [boar]; settlers = [];
    naturalRocks = []; waterTiles = [];
    resetTileIndex();
    Object.assign(boar, {
      x: f.x1 + 400, y: townHall.y, targetX: f.x1 + 480, targetY: townHall.y,
      rest: null, hidden: false, hideTarget: null, fleeTimer: 0, wanderTimer: 0,
      wanderInterval: 100, step: 0, inBase: false
    });
    camera.x = boar.x; camera.y = boar.y; clampCamera();
    const positions = [], steps = [];
    isPaused = true;
    for (let frame = 0; frame < 20; frame++) {
      rememberPositions(); tickBoars(1 / 60);
      positions.push([boar.x, boar.y]); steps.push(boar.step || 0);
    }
    return {
      maxFrameMove: Math.max(...positions.slice(1).map((p, i) => Math.hypot(p[0] - positions[i][0], p[1] - positions[i][1]))),
      animated: steps[19] > steps[0]
    };
  });
  expect(r).not.toBeNull();
  expect(r.maxFrameMove).toBeLessThan(1);
  expect(r.animated).toBe(true);
  expect(errors).toEqual([]);
});

test('what\'s near a point, found by its tiles, is what going through the list finds, as the lists change; the blocked tiles too (#299)', async ({ page }) => {
  const errors = await openGame(page);
  const r = await page.evaluate(() => {
    mapSettings = { cols: 96, rows: 96 }; window.sim.start('near-96');
    let bad = 0;
    const check = () => {
      for (let k = 0; k < 300; k++) {
        const x = Math.random() * WORLD_WIDTH, y = Math.random() * WORLD_HEIGHT, rr = 10 + Math.random() * 120;
        for (const list of [trees, naturalRocks, waterTiles, grassList]) {
          if (anyWithin(list, x, y, rr) !== list.some(o => Math.hypot(o.x - x, o.y - y) < rr)) bad++;
        }
      }
    };
    check();
    trees.splice(5, 3); grassList.push({ x: 615, y: 615 }); naturalRocks = naturalRocks.slice(10); waterTiles.pop();
    check();
    trees.push(trees.shift()); check();
    window.sim.run(10);
    settlerBlockedGrid.signature = null; const g = getSettlerBlockedGrid();
    for (let gy = 0; gy < ROWS; gy++) for (let gx = 0; gx < COLS; gx++) if ((g[gy * COLS + gx] === 1) !== computeTileBlockedForSettler(gx, gy)) bad++;
    mapSettings = { cols: 40, rows: 40 };
    return bad;
  });
  expect(r).toBe(0);
  expect(errors).toEqual([]);
});

test('a big map saves squeezed (several fit on the device) and loads back as it was (#299)', async ({ page }) => {
  test.setTimeout(60000);
  const errors = await openGame(page);
  const r = await page.evaluate(async () => {
    localStorage.clear();
    mapSettings = { cols: 512, rows: 512 }; window.sim.start('save-512');
    const was = { rocks: naturalRocks.length, water: waterTiles.length, trees: trees.length, first: { ...naturalRocks[0] }, spawner: naturalRocks.findIndex(r => r.oreSpawner) };
    await saveCurrentGame();
    const size = localStorage.getItem('sovereign-will-saves').length;
    resetGame();
    await loadGame(await saveDataOf(loadSaves()[`world:${worldSeed.value}`]));
    mapSettings = { cols: 40, rows: 40 };
    return { was, size, now: { rocks: naturalRocks.length, water: waterTiles.length, trees: trees.length, first: { ...naturalRocks[0] }, spawner: naturalRocks.findIndex(r => r.oreSpawner) }, cols: COLS };
  });
  expect(r.size).toBeLessThan(1_000_000);
  expect(r.now).toEqual(r.was);
  expect(r.cols).toBe(512);
  expect(errors).toEqual([]);
});

test('on a big map what\'s taken grows back within the frontier, round the base, not anywhere on the map (#299)', async ({ page }) => {
  const errors = await openGame(page);
  const r = await page.evaluate(() => {
    mapSettings = { cols: 256, rows: 256 }; window.sim.start('regrow-256');
    // (a forest in it, or an ore's rock, may reach a few tiles past its edge)
    const f = getFrontier(), m = 8 * TILE_SIZE, inside = o => o.x >= f.x0 - m && o.x <= f.x1 + m && o.y >= f.y0 - m && o.y <= f.y1 + m;
    const before = { trees: new Set(trees), sticks: new Set(sticks), iron: new Set(ironOres) };
    const ore = ironOres.find(resource => {
      const source = naturalRocks.find(rock => rock.oreSpawner === 'iron' &&
        rock.x === resource.oreSpawnerX && rock.y === resource.oreSpawnerY);
      return source && inside(source);
    }) || ironOres[0];
    for (let i = 0; i < 20; i++) {
      scheduleRespawn('tree'); scheduleRespawn('stick');
      scheduleRespawn('iron_ore', ore.x, ore.y, null, ore);
    }
    pendingRespawns.forEach(p => { p.timer = 0; });
    updatePendingRespawns(1);
    const grown = [...trees.filter(t => !before.trees.has(t)), ...sticks.filter(s => !before.sticks.has(s)), ...ironOres.filter(o => !before.iron.has(o))];
    mapSettings = { cols: 40, rows: 40 };
    return { grown: grown.length, inside: grown.filter(inside).length };
  });
  expect(r.grown).toBeGreaterThan(30);
  expect(r.inside).toBe(r.grown);
  expect(errors).toEqual([]);
});

test('mined ore always grows back beside its original source', async ({ page }) => {
  const errors = await openGame(page);
  const result = await page.evaluate(() => {
    mapSettings = { cols: 128, rows: 128 };
    window.sim.start('ore-source-regrowth');
    const ore = ironOres[0];
    const source = naturalRocks.find(rock => rock.oreSpawner === 'iron' &&
      rock.x === ore.oreSpawnerX && rock.y === ore.oreSpawnerY);
    ironOres.splice(ironOres.indexOf(ore), 1);
    invalidateAllPaths();
    const before = new Set(ironOres);
    scheduleRespawn('iron_ore', ore.x, ore.y, null, ore);
    pendingRespawns.at(-1).timer = 0;
    updatePendingRespawns(1);
    const regrown = ironOres.find(resource => !before.has(resource));
    return {
      hasSource: !!source,
      sourceDistance: regrown && source
        ? Math.max(Math.abs(Math.floor(regrown.x / TILE_SIZE) - Math.floor(source.x / TILE_SIZE)),
          Math.abs(Math.floor(regrown.y / TILE_SIZE) - Math.floor(source.y / TILE_SIZE)))
        : null,
      sourceMatches: !!regrown && regrown.oreSpawnerX === source?.x && regrown.oreSpawnerY === source?.y
    };
  });
  expect(result.hasSource).toBe(true);
  expect(result.sourceDistance).toBeLessThanOrEqual(3);
  expect(result.sourceMatches).toBe(true);
  expect(errors).toEqual([]);
});
