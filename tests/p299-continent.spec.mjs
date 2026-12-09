import { test, expect } from './helpers.mjs';
import { openGame } from './helpers.mjs';

// The friend's #299, step 2: a big map is a continent

test('a big map is a continent in the sea: its land never at the map\'s edge, of all its biomes, a new shape each world; a smaller map as before (#299)', async ({ page }) => {
  test.setTimeout(60000);
  const errors = await openGame(page);
  const r = await page.evaluate(() => {
    const one = (size, seed) => {
      mapSettings = { cols: size, rows: size }; window.sim.start(seed);
      const water = new Set(waterTiles.map(w => `${w.x},${w.y}`));
      const at = (gx, gy) => water.has(`${gx * TILE_SIZE + 15},${gy * TILE_SIZE + 15}`);
      let edgeLand = 0;
      for (let k = 0; k < size; k++) for (const [gx, gy] of [[k, 0], [k, size - 1], [0, k], [size - 1, k]]) if (!at(gx, gy)) edgeLand++;
      const land = size * size - waterTiles.length;
      const shape = [];
      for (let gy = 0; gy < size; gy += 4) for (let gx = 0; gx < size; gx += 4) {
        shape.push(at(gx, gy) ? 0 : 1);
      }
      return { edgeLand, landShare: land / (size * size), desert: desertTiles.length, rocks: naturalRocks.length, trees: trees.length, forests: forests.length, beach: beachTiles.length, boars: boars.length, shape: shape.join('') };
    };
    const a = one(256, 'continent-a'), b = one(256, 'continent-b'), big = one(512, 'continent-c');
    mapSettings = { cols: 60, rows: 60 }; window.sim.start('small-60');
    const small = { water: waterTiles.length, edgeWater: waterTiles.some(w => w.x < 60 || w.y < 60) };
    mapSettings = { cols: 40, rows: 40 };
    return { a, b, big, small };
  });
  for (const m of [r.a, r.b, r.big]) {
    expect(m.edgeLand).toBe(0);
    expect(m.landShare).toBeGreaterThan(0.25);
    expect(m.landShare).toBeLessThan(0.7);
    for (const k of ['desert', 'rocks', 'trees', 'forests', 'beach', 'boars']) expect(m[k]).toBeGreaterThan(0);
  }
  expect(r.a.shape).not.toBe(r.b.shape);
  // even a smaller map has a one-tile sea border
  expect(r.small.edgeWater).toBe(true);
  expect(r.small.water).toBeLessThan(400);
  expect(errors).toEqual([]);
});

test('a high lake share still creates reachable iron and coal near the start', async ({ page }) => {
  const errors = await openGame(page);
  const result = await page.evaluate(() => {
    Object.assign(GAME_CONFIG.continent, {
      shape: 'classic',
      margin: 0.07,
      islands: 0.35,
      startCoast: 14,
      forest: 0.035,
      savanna: 0.02,
      desert: 0.02,
      mountains: 0.01,
      lakes: 0.885
    });
    mapSettings = { cols: 128, rows: 128 };
    window.sim.start('LNLL-NJB7');
    const reach = getSettlerReach({ x: townHall.x, y: townHall.y });
    const hasReachableSource = (kind, ores) => naturalRocks.some(source =>
      source.oreSpawner === kind && ores.some(ore =>
        ore.oreSpawnerX === source.x && ore.oreSpawnerY === source.y &&
        getReachDistanceToResource(reach, ore) < Infinity));
    return {
      ironCount: ironOres.length,
      coalCount: coalOres.length,
      ironSource: hasReachableSource('iron', ironOres),
      coalSource: hasReachableSource('coal', coalOres),
      iron: ironOres.some(ore => getReachDistanceToResource(reach, ore) < Infinity),
      coal: coalOres.some(ore => getReachDistanceToResource(reach, ore) < Infinity),
      oreInTownHallBuffer: [...ironOres, ...coalOres].some(ore => isWithinTownHallResourceBuffer(ore.x, ore.y)),
      spawnerInTownHallBuffer: naturalRocks.some(rock => rock.oreSpawner &&
        isWithinTownHallResourceBuffer(rock.x, rock.y))
    };
  });
  expect(result.ironCount).toBeGreaterThan(1);
  expect(result.coalCount).toBeGreaterThan(1);
  expect(result.ironSource).toBe(true);
  expect(result.coalSource).toBe(true);
  expect(result.iron).toBe(true);
  expect(result.coal).toBe(true);
  expect(result.oreInTownHallBuffer).toBe(false);
  expect(result.spawnerInTownHallBuffer).toBe(false);
  expect(errors).toEqual([]);
});

test('linked continent bridges vary from one to two based on the world seed', async ({ page }) => {
  await openGame(page);
  const result = await page.evaluate(async () => {
    const { continentShapeCountForSeed, continentShapeElevation } = await import('/js/engine/world/continent-shape.js');
    const seeds = Array.from({ length: 30 }, (_, index) => `linked-bridges-${index}`);
    const counts = seeds.map(seed => continentShapeCountForSeed('linked', seed));
    return {
      counts,
      singleVsTwo: [
        continentShapeElevation('linked', 0, 0.4, 0.5, 1),
        continentShapeElevation('linked', 0, 0.4, 0.5, 2)
      ]
    };
  });
  expect(result.counts.every(count => count >= 1 && count <= 2)).toBe(true);
  expect(new Set(result.counts)).toEqual(new Set([1, 2]));
  expect(result.singleVsTwo[0]).toBeLessThan(result.singleVsTwo[1]);
});

test('bay counts vary from four to eight based on the world seed', async ({ page }) => {
  await openGame(page);
  const counts = await page.evaluate(async () => {
    const { continentShapeCountForSeed } = await import('/js/engine/world/continent-shape.js');
    return Array.from({ length: 30 }, (_, index) =>
      continentShapeCountForSeed('bays', `continent-bays-${index}`));
  });
  expect(counts.every(count => count >= 4 && count <= 8)).toBe(true);
  expect(new Set(counts)).toEqual(new Set([4, 5, 6, 7, 8]));
});

test('bay angles are irregular and repeatable for the same world seed', async ({ page }) => {
  await openGame(page);
  const results = await page.evaluate(async () => {
    const { continentBayAnglesForSeed } = await import('/js/engine/world/continent-shape.js');
    return Array.from({ length: 30 }, (_, index) => {
      const seed = `irregular-bay-layout-${index}`;
      const angles = continentBayAnglesForSeed(seed);
      const gaps = angles.map((angle, i) => {
        const next = angles[(i + 1) % angles.length] + (i === angles.length - 1 ? Math.PI * 2 : 0);
        return next - angle;
      });
      return { angles, repeated: JSON.stringify(angles) === JSON.stringify(continentBayAnglesForSeed(seed)), gaps };
    });
  });
  expect(results.every(result => result.repeated)).toBe(true);
  expect(results.every(result => Math.min(...result.gaps) >= 0.42)).toBe(true);
  expect(results.some(result => Math.max(...result.gaps) > 1.5)).toBe(true);
});

test('coastal lakes can reach the ocean and receive a full shore without replacing the coastline', async ({ page }) => {
  const errors = await openGame(page);
  const r = await page.evaluate(() => {
    mapSettings = { cols: 128, rows: 128 };
    window.sim.start('continent-lake-beaches-1');
    const key = tile => `${tile.x},${tile.y}`;
    const water = new Set(waterTiles.map(key));
    const sea = new Set(['15,15']), queue = [[15, 15]];
    for (let i = 0; i < queue.length; i++) {
      for (const [dx, dy] of [[TILE_SIZE, 0], [-TILE_SIZE, 0], [0, TILE_SIZE], [0, -TILE_SIZE]]) {
        const next = [queue[i][0] + dx, queue[i][1] + dy], nextKey = `${next[0]},${next[1]}`;
        if (water.has(nextKey) && !sea.has(nextKey)) { sea.add(nextKey); queue.push(next); }
      }
    }
    const connectedLakeTiles = waterTiles.filter(tile => !tile.isOcean && sea.has(key(tile)));
    const inlandLakeTiles = waterTiles.filter(tile => !tile.isOcean && !sea.has(key(tile)));
    const oceanTagged = waterTiles.filter(tile => tile.isOcean).every(tile => sea.has(key(tile)));
    const lakeTagged = connectedLakeTiles.length > 0 && connectedLakeTiles.every(tile => !tile.isOcean) &&
      inlandLakeTiles.length > 0;
    const touches = (tile, group) => [-1, 0, 1].some(dx => [-1, 0, 1].some(dy =>
      group.has(`${tile.x + dx * TILE_SIZE},${tile.y + dy * TILE_SIZE}`)));
    const lake = new Set(waterTiles.filter(tile => !tile.isOcean).map(key));
    const lakeBeaches = beachTiles.filter(tile => touches(tile, lake));
    const seaBeaches = beachTiles.filter(tile => touches(tile, sea));
    const beach = new Set(beachTiles.map(key));
    const connectedLakeShore = new Set();
    for (const tile of connectedLakeTiles) {
      for (const [dx, dy] of [[TILE_SIZE, 0], [-TILE_SIZE, 0], [0, TILE_SIZE], [0, -TILE_SIZE]]) {
        const x = tile.x + dx, y = tile.y + dy, gx = Math.floor(x / TILE_SIZE), gy = Math.floor(y / TILE_SIZE);
        const next = `${x},${y}`;
        if (!water.has(next) && !thingAt(desertTiles, x, y) && !isBorderZone(gx, gy)) connectedLakeShore.add(next);
      }
    }
    return {
      lakes: lake.size,
      connectedLakeTiles: connectedLakeTiles.length,
      inlandLakeTiles: inlandLakeTiles.length,
      lakeBeaches: lakeBeaches.length,
      seaBeaches: seaBeaches.length,
      oceanTagged,
      lakeTagged,
      connectedLakeBeachCoverage: [...connectedLakeShore].filter(tile => beach.has(tile)).length / connectedLakeShore.size,
      lakeBeachesTouchWater: lakeBeaches.every(tile => touches(tile, water)),
      beachesAvoidWater: beachTiles.every(tile => !water.has(key(tile)))
    };
  });
  expect(r.lakes).toBeGreaterThan(0);
  expect(r.connectedLakeTiles).toBeGreaterThan(0);
  expect(r.inlandLakeTiles).toBeGreaterThan(0);
  expect(r.lakeBeaches).toBeGreaterThan(0);
  expect(r.seaBeaches).toBeGreaterThan(0);
  expect(r.oceanTagged).toBe(true);
  expect(r.lakeTagged).toBe(true);
  expect(r.connectedLakeBeachCoverage).toBe(1);
  expect(r.lakeBeachesTouchWater).toBe(true);
  expect(r.beachesAvoidWater).toBe(true);
  expect(errors).toEqual([]);
});

test('the central lake has a varied shore and a two-tile rock-free margin', async ({ page }) => {
  const errors = await openGame(page);
  const result = await page.evaluate(() => {
    GAME_CONFIG.continent.shape = 'lake';
    mapSettings = { cols: 128, rows: 128 };
    window.sim.start('lake-shape-and-rock-margin');
    const key = tile => `${tile.x},${tile.y}`;
    const water = new Set(waterTiles.map(key));
    const sea = new Set(['15,15']), queue = [[15, 15]];
    for (let i = 0; i < queue.length; i++) {
      for (const [dx, dy] of [[TILE_SIZE, 0], [-TILE_SIZE, 0], [0, TILE_SIZE], [0, -TILE_SIZE]]) {
        const next = [queue[i][0] + dx, queue[i][1] + dy], nextKey = `${next[0]},${next[1]}`;
        if (water.has(nextKey) && !sea.has(nextKey)) { sea.add(nextKey); queue.push(next); }
      }
    }
    const inland = new Set(waterTiles.filter(tile => !sea.has(key(tile))).map(key));
    const seen = new Set(), lakes = [];
    for (const first of inland) {
      if (seen.has(first)) continue;
      const component = [first];
      seen.add(first);
      for (let i = 0; i < component.length; i++) {
        const [x, y] = component[i].split(',').map(Number);
        for (const [dx, dy] of [[TILE_SIZE, 0], [-TILE_SIZE, 0], [0, TILE_SIZE], [0, -TILE_SIZE]]) {
          const next = `${x + dx},${y + dy}`;
          if (inland.has(next) && !seen.has(next)) { seen.add(next); component.push(next); }
        }
      }
      lakes.push(component);
    }
    const central = lakes.sort((a, b) => b.length - a.length)[0] || [];
    const cells = new Set(central.map(tile => {
      const [x, y] = tile.split(',').map(Number);
      return `${(x - 15) / TILE_SIZE},${(y - 15) / TILE_SIZE}`;
    }));
    const noRock = new Set();
    for (const tile of cells) {
      const [x, y] = tile.split(',').map(Number);
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) noRock.add(`${x + dx},${y + dy}`);
    }
    const rocksNearLake = naturalRocks.some(rock => noRock.has(`${(rock.x - 15) / TILE_SIZE},${(rock.y - 15) / TILE_SIZE}`));
    const xs = [...cells].map(tile => Number(tile.split(',')[0]));
    const ys = [...cells].map(tile => Number(tile.split(',')[1]));
    const centerX = (Math.min(...xs) + Math.max(...xs)) / 2;
    const centerY = (Math.min(...ys) + Math.max(...ys)) / 2;
    const radiusX = (Math.max(...xs) - Math.min(...xs) + 1) / 2;
    const radiusY = (Math.max(...ys) - Math.min(...ys) + 1) / 2;
    const edge = [...cells].filter(tile => {
      const [x, y] = tile.split(',').map(Number);
      return ![[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => cells.has(`${x + dx},${y + dy}`));
    });
    const shoreline = new Set();
    for (const tile of cells) {
      const [x, y] = tile.split(',').map(Number);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const next = `${(x + dx) * TILE_SIZE + 15},${(y + dy) * TILE_SIZE + 15}`;
        if (!water.has(next)) shoreline.add(next);
      }
    }
    const beach = new Set(beachTiles.map(key));
    const radii = edge.map(tile => {
      const [x, y] = tile.split(',').map(Number);
      return Math.hypot((x - centerX) / radiusX, (y - centerY) / radiusY);
    });
    const beachCoverage = [...shoreline].filter(tile => beach.has(tile)).length / shoreline.size;
    return {
      lakeTiles: central.length,
      rocksNearLake,
      edgeVariation: Math.max(...radii) - Math.min(...radii),
      beachCoverage
    };
  });
  expect(result.lakeTiles).toBeGreaterThan(0);
  expect(result.rocksNearLake).toBe(false);
  expect(result.edgeVariation).toBeGreaterThan(0.1);
  expect(result.beachCoverage).toBeGreaterThan(0.6);
  expect(errors).toEqual([]);
});

test('the seed and island setting determine a growing island in the great lake', async ({ page }) => {
  const errors = await openGame(page);
  const result = await page.evaluate(async () => {
    const { centralLakeIslandThresholdForSeed } = await import('/js/engine/world/continent-shape.js');
    const seed = 'great-lake-center-island';
    const threshold = centralLakeIslandThresholdForSeed(seed);
    const centerLand = islands => {
      GAME_CONFIG.continent.shape = 'lake';
      GAME_CONFIG.continent.islands = islands;
      GAME_CONFIG.continent.lakes = 0;
      mapSettings = { cols: 128, rows: 128 };
      window.sim.start(seed);
      const water = new Set(waterTiles.map(tile => {
        const { gx, gy } = getGridPos(tile.x, tile.y);
        return `${gx},${gy}`;
      }));
      const cells = [];
      for (let gy = 60; gy <= 68; gy++) {
        for (let gx = 60; gx <= 68; gx++) {
          if (!water.has(`${gx},${gy}`)) cells.push(`${gx},${gy}`);
        }
      }
      return cells.sort();
    };
    const none = centerLand(threshold);
    const partial = centerLand((threshold + 1) / 2);
    const full = centerLand(1);
    const repeated = centerLand(1);
    return { threshold, none, partial, full, repeated };
  });
  expect(result.none).toHaveLength(0);
  expect(result.partial.length).toBeGreaterThan(0);
  expect(result.full.length).toBeGreaterThan(result.partial.length);
  expect(result.repeated).toEqual(result.full);
  expect(errors).toEqual([]);
});

test('the start: on grassland far from the sea, room round the hall, rock, ore, trees and food near; settlers walk up to the hall; waves come on land joined to it (#299)', async ({ page }) => {
  test.setTimeout(60000);
  const errors = await openGame(page);
  const r = await page.evaluate(() => {
    const out = [];
    for (const seed of ['start-a', 'start-b', 'start-c']) {
      mapSettings = { cols: 256, rows: 256 }; window.sim.start(seed);
      const near = (list, tiles) => list.filter(o => Math.hypot(o.x - townHall.x, o.y - townHall.y) < tiles * TILE_SIZE).length;
      // the sea: the water joined to the map's corner (a lake may be near; the sea farther)
      const water = new Set(waterTiles.map(w => `${w.x},${w.y}`)), sea = new Set(['15,15']), queue = [[15, 15]];
      for (let i = 0; i < queue.length; i++) for (const [dx, dy] of [[30, 0], [-30, 0], [0, 30], [0, -30]]) {
        const k = `${queue[i][0] + dx},${queue[i][1] + dy}`;
        if (water.has(k) && !sea.has(k)) { sea.add(k); queue.push([queue[i][0] + dx, queue[i][1] + dy]); }
      }
      const seaNear = waterTiles.filter(w => sea.has(`${w.x},${w.y}`) && Math.hypot(w.x - townHall.x, w.y - townHall.y) < 6 * TILE_SIZE).length;
      const blockedNear = [...trees, ...boulders, ...naturalRocks, ...waterTiles].some(o => Math.hypot(o.x - townHall.x, o.y - townHall.y) < 4.5 * TILE_SIZE);
      const spots = Array.from({ length: 20 }, () => getRandomBorderPos());
      const joined = getEnemyReach();
      const onLand = spots.every(p => joined[Math.floor(p.y / TILE_SIZE) * COLS + Math.floor(p.x / TILE_SIZE)] === 1);
      // they eat at the hall
      stock.food = 2; settlers.forEach(s => { s.hunger = 999; s.wantsMeal = true; });
      let ate = false;
      for (let f = 0; f < 900 && !ate; f++) { update(1 / 60); ate = settlers.every(s => s.eating || !s.wantsMeal); }
      out.push({ seed, hallOnCorner: townHall.x % TILE_SIZE === 0 && townHall.y % TILE_SIZE === 0, seaNear, blockedNear, rock: near(naturalRocks, 26), iron: near(getOreSpawners('iron'), 30), coal: near(getOreSpawners('coal'), 30), trees: near(trees, 20), food: near(berryBushes, 20) + near(boars, 25), onLand, ate });
    }
    mapSettings = { cols: 40, rows: 40 };
    return out;
  });
  for (const s of r) {
    expect(s).toMatchObject({ hallOnCorner: true, seaNear: 0, blockedNear: false, onLand: true, ate: true });
    expect(s.rock).toBeGreaterThan(3);
    expect(s.iron + s.coal).toBeGreaterThanOrEqual(1);
    expect(s.trees).toBeGreaterThan(10);
    expect(s.food).toBeGreaterThan(0);
  }
  expect(errors).toEqual([]);
});

test('a continent starts with 3–5 boars in the player territory', async ({ page }) => {
  test.setTimeout(60000);
  const errors = await openGame(page);
  const counts = await page.evaluate(() => {
    const results = [];
    for (const seed of ['start-boars-a', 'start-boars-b', 'start-boars-c']) {
      mapSettings = { cols: 192, rows: 192 }; window.sim.start(seed);
      const half = GAME_CONFIG.territory.startTiles / 2;
      results.push(boars.filter(b => {
        const gx = Math.floor(b.x / TILE_SIZE), gy = Math.floor(b.y / TILE_SIZE);
        return gx >= Math.floor(townHall.x / TILE_SIZE) - half && gx < Math.floor(townHall.x / TILE_SIZE) + half &&
          gy >= Math.floor(townHall.y / TILE_SIZE) - half && gy < Math.floor(townHall.y / TILE_SIZE) + half;
      }).length);
    }
    mapSettings = { cols: 40, rows: 40 };
    return results;
  });
  expect(counts.every(n => n >= 3 && n <= 5)).toBe(true);
  expect(errors).toEqual([]);
});
