import { test, expect } from './helpers.mjs';

// The main menu's scenes (#256)
test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 700 });
  await page.addInitScript(() => { try { localStorage.setItem('sovereign-will-language', 'ru'); } catch (e) { /* none */ } });
});
const opened = page => page.waitForFunction(() => document.getElementById('main-menu').classList.contains('lifted'));

test('each menu scene works behind the menu, including the island raft route (#256)', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('/');
  await opened(page);
  await expect(page.locator('#main-menu .main-menu-content[data-screen="home"]')).toBeVisible();
  expect(await page.evaluate(() => MENU_SCENES)).not.toContain('archers');
  expect(await page.evaluate(() => MENU_SCENES.includes(menuWorld.scene))).toBe(true); // (one at random)
  expect(await page.evaluate(() => getComputedStyle(document.getElementById('gameCanvas')).filter)).not.toContain('blur');
  const scene = name => page.evaluate(name => {
    enterMenuWorld(name);
    const water = new Set(waterTiles.map(tile => `${tile.x},${tile.y}`));
    const sand = new Set([...game.desertTiles, ...game.beachTiles].map(tile => `${tile.x},${tile.y}`));
    const shoreViolations = Object.entries(GAME_CONFIG.mapResources).flatMap(([kind, definition]) =>
      (game[definition.list] || []).filter(resource => {
        const key = `${resource.x},${resource.y}`;
        const allowed = ['natural_rock', 'cactus', 'boulder', 'pebble', 'raft_wreck'].includes(kind) || (kind === 'tree' && resource.palm);
        return water.has(key) || (sand.has(key) && !allowed);
      }).map(() => kind));
    return {
      settlers: settlers.map(s => [s.weapon, s.tool, !!s.shield, s.armor || null, !!s.backpack, !!s.wateringCan]),
      buildings: buildings.map(b => b.type), water: waterTiles.length, fishing: waterTiles.filter(w => w.isFishing).length, zones: farmZones.length, boars: boars.length,
      grass: game.grassList.length,
      beaches: game.beachTiles.length, palms: game.trees.filter(tree => tree.palm).length,
      terrain: { biome: menuWorld.terrain, desert: game.desertTiles.length, savanna: game.savannaTiles.length, total: game.COLS * game.ROWS },
      farmCrop: menuWorld.farmCrop, zoneCrops: [...new Set(farmZones.map(zone => zone.crop))],
      infiniteCropSeeds: stock[`${menuWorld.farmCrop}Seeds`] === Infinity,
      shoreViolations
    };
  }, name);
  const hunt = await scene('hunt');
  expect(hunt.settlers[0]).toEqual(['spear', 'none', false, null, false, false]);
  expect(hunt.settlers.length).toBeLessThanOrEqual(2);
  expect(hunt).toMatchObject({ boars: 3, shoreViolations: [] });
  expect(hunt.palms).toBe(0);
  expect(['grassland', 'savanna']).toContain(hunt.terrain.biome);
  expect(hunt.terrain.desert).toBe(0);
  const fishing = await scene('fishing');
  expect(fishing).toMatchObject({ settlers: [['fist', 'rod', false, null, false, false], ['fist', 'none', false, null, false, false]], buildings: ['campfire'], water: 4, fishing: 4, boars: 0, shoreViolations: [] });
  expect(fishing.grass).toBeGreaterThan(7);
  expect(fishing.beaches).toBeGreaterThan(0);
  expect(fishing.palms).toBeGreaterThan(0);
  expect(await scene('fight')).toMatchObject({ settlers: [['sword', 'none', true, null, false, false], ['sword', 'none', true, null, false, false], ['fist', 'medbag', false, 'iron', false, false]], shoreViolations: [] });
  const farm = await scene('farm');
  expect(['wheat', 'rice']).toContain(farm.farmCrop);
  expect(farm.zoneCrops).toEqual([farm.farmCrop]);
  expect(farm).toMatchObject({ settlers: [['fist', 'hoe', false, null, true, true]], buildings: ['dung_heap'], water: 1, zones: 6, infiniteCropSeeds: true, shoreViolations: [] });
  expect(farm.beaches).toBeGreaterThan(0);
  expect(farm.palms).toBeGreaterThan(0);
  const resizedFarm = await page.evaluate(() => { enterMenuWorld(); return { crop: menuWorld.farmCrop, terrain: menuWorld.terrain, zones: [...new Set(farmZones.map(zone => zone.crop))] }; });
  expect(resizedFarm).toEqual({ crop: farm.farmCrop, terrain: farm.terrain.biome, zones: [farm.farmCrop] });
  const loadFarm = value => page.evaluate(value => {
    const random = Math.random;
    try {
      Math.random = () => value;
      enterMenuWorld('farm');
      return {
        crop: menuWorld.farmCrop, zones: [...new Set(farmZones.map(zone => zone.crop))],
        wheatSeeds: stock.wheatSeeds === Infinity, riceSeeds: stock.riceSeeds === Infinity
      };
    } finally { Math.random = random; }
  }, value);
  expect(await loadFarm(0.25)).toEqual({ crop: 'wheat', zones: ['wheat'], wheatSeeds: true, riceSeeds: false });
  expect(await loadFarm(0.75)).toEqual({ crop: 'rice', zones: ['rice'], wheatSeeds: false, riceSeeds: true });
  // the farm runs: the farmer plants
  const farmRun = await page.evaluate(() => { for (let f = 0; f < 60 * 30; f++) stepGame(1 / 60); return { planted: farmPlots.length + blueprints.filter(b => b.type === menuWorld.farmCrop).length, infiniteCropSeeds: stock[`${menuWorld.farmCrop}Seeds`] === Infinity }; });
  expect(farmRun.planted).toBeGreaterThan(0);
  expect(farmRun.infiniteCropSeeds).toBe(true);
  const islands = await page.evaluate(() => {
    enterMenuWorld('islands');
    const first = [Math.floor(townHall.x / TILE_SIZE), Math.floor(townHall.y / TILE_SIZE)];
    const far = [Math.floor(game.berryBushes[1].x / TILE_SIZE), Math.floor(game.berryBushes[1].y / TILE_SIZE)];
    const waterGrid = game.waterTiles.map(tile => [Math.floor(tile.x / TILE_SIZE), Math.floor(tile.y / TILE_SIZE)]);
    const minX = Math.min(...waterGrid.map(([x]) => x)), maxX = Math.max(...waterGrid.map(([x]) => x));
    const minY = Math.min(...waterGrid.map(([, y]) => y)), maxY = Math.max(...waterGrid.map(([, y]) => y));
    const normal = maxX - minX + 1 === 5
      ? [Math.sign(far[0] - first[0]), 0]
      : maxY - minY + 1 === 5
        ? [0, Math.sign(far[1] - first[1])]
        : [Math.sign(far[0] - first[0]), Math.sign(far[1] - first[1])];
    const project = ([x, y]) => x * normal[0] + y * normal[1];
    const waterProjection = waterGrid.map(project);
    const minProjection = Math.min(...waterProjection), maxProjection = Math.max(...waterProjection);
    const sideOf = point => project(point) < minProjection ? 'before'
      : project(point) > maxProjection ? 'after' : 'water';
    const countsBySide = resources => resources.reduce((counts, resource) => {
      const side = sideOf([Math.floor(resource.x / TILE_SIZE), Math.floor(resource.y / TILE_SIZE)]);
      counts[side]++;
      return counts;
    }, { before: 0, after: 0, water: 0 });
    const kindsBySide = side => Object.entries(GAME_CONFIG.mapResources).flatMap(([kind, definition]) =>
      (game[definition.list] || []).filter(resource =>
        sideOf([Math.floor(resource.x / TILE_SIZE), Math.floor(resource.y / TILE_SIZE)]) === side
      ).map(() => kind)
    ).filter((kind, index, kinds) => kinds.indexOf(kind) === index).sort();
    const sandTiles = new Set([...game.beachTiles, ...game.desertTiles].map(tile => `${tile.x},${tile.y}`));
    const beachViolations = Object.entries(GAME_CONFIG.mapResources).flatMap(([kind, definition]) =>
      (game[definition.list] || []).filter(resource => {
        const key = `${resource.x},${resource.y}`;
        return sandTiles.has(key) &&
          !['natural_rock', 'cactus', 'boulder', 'pebble'].includes(kind) &&
          !(kind === 'tree' && resource.palm);
      }).map(() => kind)
    );
    const dock = game.buildings.find(building => building.type === 'dock');
    const palms = game.trees.filter(tree => tree.palm);
    const beachTiles = new Set(game.beachTiles.map(tile => `${tile.x},${tile.y}`));
    return {
      settlers: game.settlers.map(s => [s.role, !!s.backpack]),
      buildings: game.buildings.map(b => b.type),
      rafts: game.rafts.length,
      dock: {
        gx: Math.floor(dock.x / TILE_SIZE), gy: Math.floor(dock.y / TILE_SIZE),
        waterGx: Math.floor(dock.pierWater.x / TILE_SIZE), waterGy: Math.floor(dock.pierWater.y / TILE_SIZE)
      },
      hall: [first[0], first[1]],
      lakeNormal: normal,
      dockGap: minProjection - project(first),
      dockOffset: Math.abs(
        ((Math.floor(dock.x / TILE_SIZE) - Math.round(game.COLS / 2)) * -normal[1] +
          (Math.floor(dock.y / TILE_SIZE) - Math.round(game.ROWS / 2)) * normal[0]) /
        (normal[0] ** 2 + normal[1] ** 2)
      ),
      berries: game.berryBushes.length,
      grass: game.grassList.length,
      palms: palms.length,
      palmsOnBeach: palms.filter(tree => beachTiles.has(`${tree.x},${tree.y}`)).length,
      resources: {
        berries: countsBySide(game.berryBushes),
        grass: countsBySide(game.grassList),
        palms: countsBySide(palms),
        pebbles: countsBySide(game.pebbles),
        trees: countsBySide(game.trees.filter(tree => !tree.palm)),
        sticks: countsBySide(game.sticks)
      },
      homeKinds: kindsBySide('before'),
      farKinds: kindsBySide('after'),
      beachViolations,
      scale: menuWorld.viewScale,
      lake: {
        columns: maxX - minX + 1, rows: maxY - minY + 1,
        layers: maxProjection - minProjection + 1,
        tiles: waterGrid.length
      },
      straightShore: game.waterTiles.every(tile => tile.straightShore),
      shoreSides: [first, far].map(sideOf),
      beachCounts: countsBySide(game.beachTiles)
    };
  });
  expect(islands).toMatchObject({ settlers: [['worker', false]], buildings: ['dock'], rafts: 1 });
  expect(islands.scale).toBe(1.6);
  expect(islands.lake.layers).toBe(5);
  if (islands.lakeNormal[0]) {
    expect(islands.lake.columns).toBe(5);
    expect(islands.lake.rows).toBeGreaterThan(5);
  } else {
    expect(islands.lake.rows).toBe(5);
    expect(islands.lake.columns).toBeGreaterThan(5);
  }
  expect(islands.lake.tiles).toBeGreaterThan(islands.lake.layers * 5);
  expect(islands.straightShore).toBe(true);
  expect(islands.shoreSides).toEqual(['before', 'after']);
  expect(islands.dockGap).toBe(3);
  expect(islands.dockOffset).toBeGreaterThanOrEqual(1);
  expect(islands.dockOffset).toBeLessThanOrEqual(2);
  expect(Math.abs(islands.dock.gx - islands.dock.waterGx) + Math.abs(islands.dock.gy - islands.dock.waterGy)).toBe(1);
  expect(islands.palms).toBeGreaterThanOrEqual(2);
  expect(islands.palms).toBeLessThanOrEqual(4);
  expect(islands.palmsOnBeach).toBe(islands.palms);
  for (const resource of ['berries', 'palms', 'trees']) {
    expect(islands.resources[resource].before + islands.resources[resource].after, resource).toBeGreaterThanOrEqual(2);
    expect(islands.resources[resource].before + islands.resources[resource].after).toBeLessThanOrEqual(4);
    expect(islands.resources[resource].water).toBe(0);
  }
  expect(islands.resources.berries.before).toBe(0);
  expect(islands.resources.berries.after).toBe(islands.berries);
  expect(islands.resources.pebbles.before + islands.resources.pebbles.after).toBe(0);
  expect(islands.resources.trees.before).toBeGreaterThanOrEqual(2);
  expect(islands.resources.trees.after).toBe(0);
  expect(islands.resources.grass.before).toBe(0);
  expect(islands.resources.grass.after).toBeGreaterThanOrEqual(1);
  expect(islands.resources.grass.after).toBeLessThanOrEqual(3);
  expect(islands.resources.sticks.before + islands.resources.sticks.after).toBe(0);
  expect(islands.homeKinds).toEqual(['tree']);
  expect(islands.farKinds).toEqual(['berry_bush', 'grass', 'tree']);
  expect(islands.beachViolations).toEqual([]);
  expect(islands.beachCounts.before).toBeGreaterThan(0);
  expect(islands.beachCounts.after).toBeGreaterThan(0);
  const resourceCounts = value => page.evaluate(value => {
    const random = Math.random;
    try {
      Math.random = () => value;
      enterMenuWorld('islands');
      return {
        berries: game.berryBushes.length, grass: game.grassList.length,
        palms: game.trees.filter(tree => tree.palm).length, pebbles: game.pebbles.length,
        trees: game.trees.filter(tree => !tree.palm).length, sticks: game.sticks.length
      };
    } finally { Math.random = random; }
  }, value);
  expect(await resourceCounts(0.1)).toEqual({ berries: 2, grass: 1, palms: 2, pebbles: 0, trees: 2, sticks: 0 });
  expect(await resourceCounts(0.9)).toEqual({ berries: 4, grass: 3, palms: 4, pebbles: 0, trees: 4, sticks: 0 });
  const dockSpots = value => page.evaluate(value => {
    const random = Math.random;
    try {
      Math.random = () => value;
      enterMenuWorld('islands');
      const dock = game.buildings.find(building => building.type === 'dock');
      return [Math.floor(dock.x / TILE_SIZE), Math.floor(dock.y / TILE_SIZE)];
    } finally { Math.random = random; }
  }, value);
  expect(await dockSpots(0.1)).not.toEqual(await dockSpots(0.9));
  expect(errors).toEqual([]);
});

test('island resources can spawn across the full visible land on both shores', async ({ page }) => {
  await page.goto('/');
  await opened(page);
  const extents = await page.evaluate(() => {
    const originalRandom = Math.random;
    const result = { homeAcross: 0, homeDepth: 0, farAcross: 0, farDepth: 0 };
    try {
      for (let seed = 1; seed <= 12; seed++) {
        let state = seed;
        Math.random = () => {
          state = (state * 1664525 + 1013904223) >>> 0;
          return state / 4294967296;
        };
        enterMenuWorld('islands');
        const water = game.waterTiles.map(tile => [Math.floor(tile.x / TILE_SIZE), Math.floor(tile.y / TILE_SIZE)]);
        const axis = Math.max(...water.map(([x]) => x)) - Math.min(...water.map(([x]) => x)) + 1 === 5
          ? [1, 0] : [0, 1];
        const hall = [Math.floor(townHall.x / TILE_SIZE), Math.floor(townHall.y / TILE_SIZE)];
        const firstBerry = [Math.floor(game.berryBushes[0].x / TILE_SIZE), Math.floor(game.berryBushes[0].y / TILE_SIZE)];
        const farSign = Math.sign((firstBerry[0] - hall[0]) * axis[0] + (firstBerry[1] - hall[1]) * axis[1]);
        const normal = [axis[0] * farSign, axis[1] * farSign];
        const tangent = [-normal[1], normal[0]];
        const project = ([x, y], direction) => x * direction[0] + y * direction[1];
        const center = [Math.round(game.COLS / 2), Math.round(game.ROWS / 2)];
        const waterProjection = water.map(point => project(point, normal));
        const minWater = Math.min(...waterProjection), maxWater = Math.max(...waterProjection);
        const measure = (resources, side) => resources.forEach(resource => {
          const point = [Math.floor(resource.x / TILE_SIZE), Math.floor(resource.y / TILE_SIZE)];
          const across = Math.abs(project(point, tangent) - project(center, tangent));
          const depth = side === 'home' ? minWater - project(point, normal) : project(point, normal) - maxWater;
          result[`${side}Across`] = Math.max(result[`${side}Across`], across);
          result[`${side}Depth`] = Math.max(result[`${side}Depth`], depth);
        });
        measure(game.trees.filter(tree => !tree.palm), 'home');
        measure([...game.berryBushes, ...game.grassList], 'far');
      }
    } finally { Math.random = originalRandom; }
    return result;
  });
  expect(extents.homeAcross).toBeGreaterThan(3);
  expect(extents.homeDepth).toBeGreaterThan(3);
  expect(extents.farAcross).toBeGreaterThan(3);
  expect(extents.farDepth).toBeGreaterThan(4);
});

test('the island settler crosses by raft, gathers, and delivers to storage', async ({ page }) => {
  await page.goto('/');
  await opened(page);
  const result = await page.evaluate(() => {
    enterMenuWorld('islands');
    const settler = game.settlers[0];
    const waterGrid = game.waterTiles.map(tile => [Math.floor(tile.x / TILE_SIZE), Math.floor(tile.y / TILE_SIZE)]);
    const normal = Math.max(...waterGrid.map(([x]) => x)) - Math.min(...waterGrid.map(([x]) => x)) + 1 === 5
      ? [1, 0] : [0, 1];
    const hall = [Math.floor(townHall.x / TILE_SIZE), Math.floor(townHall.y / TILE_SIZE)];
    const firstBerry = [Math.floor(game.berryBushes[0].x / TILE_SIZE), Math.floor(game.berryBushes[0].y / TILE_SIZE)];
    const farSign = Math.sign((firstBerry[0] - hall[0]) * normal[0] + (firstBerry[1] - hall[1]) * normal[1]);
    const isFar = resource => ((Math.floor(resource.x / TILE_SIZE) - hall[0]) * normal[0] +
      (Math.floor(resource.y / TILE_SIZE) - hall[1]) * normal[1]) * farSign > 0;
    const availableResources = () => ['berry_bush', 'grass'].flatMap(kind => {
      const list = game[GAME_CONFIG.mapResources[kind].list] || [];
      return list.filter(isFar).map(resource => ({ kind, resource }));
    });
    const initialResources = new Set(availableResources().map(({ resource }) => resource));
    const view = canvas.getBoundingClientRect();
    let usedRaft = false;
    let awaitingBoardingWithCargo = false;
    let crossingWithCargo = false;
    let replacementKind = null;
    let replacementVisible = false;
    let replacementOnBeach = false;
    for (let frame = 0; frame < 60 * 90; frame++) {
      stepGame(1 / 60);
      const raft = game.rafts.find(candidate => candidate.passenger === settler);
      usedRaft ||= !!raft;
      if (raft && settler.carrying) {
        awaitingBoardingWithCargo ||= !settler.onRaft;
        crossingWithCargo ||= !!settler.onRaft;
      }
      const replacement = availableResources().find(({ resource }) => !initialResources.has(resource));
      if (replacement) {
        replacementKind = replacement.kind;
        const x = view.left + view.width / 2 + (replacement.resource.x - camera.x) * menuWorld.viewScale;
        const y = view.top + view.height / 2 + (replacement.resource.y - camera.y) * menuWorld.viewScale;
        replacementVisible = x >= view.left && x <= view.right && y >= view.top && y <= view.bottom;
        replacementOnBeach = game.beachTiles.some(tile =>
          tile.x === replacement.resource.x && tile.y === replacement.resource.y
        );
      }
    }
    return {
      usedRaft, awaitingBoardingWithCargo, crossingWithCargo, replacementKind, replacementVisible, replacementOnBeach,
      berries: game.foodMix.berries || 0, herbs: stock.herbs || 0
    };
  });
  expect(result.usedRaft).toBe(true);
  expect(result.awaitingBoardingWithCargo).toBe(true);
  expect(result.crossingWithCargo).toBe(true);
  expect(['berry_bush', 'grass']).toContain(result.replacementKind);
  expect(result.replacementVisible).toBe(true);
  expect(result.replacementOnBeach).toBe(false);
  expect(result.berries + result.herbs).toBeGreaterThan(0);
});

test('the hunter keeps his scene faction when tapped, while the island settler still cycles factions', async ({ page }) => {
  await page.goto('/');
  await opened(page);
  const result = await page.evaluate(() => {
    const ready = Object.values(GAME_CONFIG.factions).filter(faction => faction.ready).map(faction => faction.id);
    const tapSceneCharacter = scene => {
      menuWorld.characterFaction = 'humans';
      enterMenuWorld(scene);
      const character = game.settlers[0];
      const view = canvas.getBoundingClientRect();
      const tapCharacter = () => menuWorldTap(
        view.left + view.width / 2 + (character.x - camera.x) * menuWorld.viewScale,
        view.top + view.height / 2 + (character.y - camera.y) * menuWorld.viewScale
      );
      const snapshots = ready.map(() => {
        tapCharacter();
        return {
          faction: menuWorld.faction,
          type: character.type,
          expectedType: GAME_CONFIG.factions[menuWorld.faction].startUnits,
          role: character.role,
          weapon: character.weapon,
          backpack: !!character.backpack
        };
      });
      return { initialFaction: snapshots[0].faction, snapshots };
    };
    return { ready, hunt: tapSceneCharacter('hunt'), islands: tapSceneCharacter('islands') };
  });
  expect(result.ready).toContain('humans');
  const humanIndex = result.ready.indexOf('humans');
  const expectedCycle = result.ready.slice(humanIndex + 1).concat(result.ready.slice(0, humanIndex + 1));
  expect(result.ready).toContain(result.hunt.initialFaction);
  expect(result.hunt.snapshots.map(character => character.faction)).toEqual(Array(result.ready.length).fill(result.hunt.initialFaction));
  for (const [scene, role] of [['hunt', 'soldier'], ['islands', 'worker']]) {
    if (scene === 'islands') expect(result[scene].snapshots.map(character => character.faction)).toEqual(expectedCycle);
    for (const character of result[scene].snapshots) {
      expect(character.type).toBe(character.expectedType);
      expect(character.role).toBe(role);
      expect(character.backpack).toBe(false);
      if (scene === 'hunt') expect(character.weapon).toBe('spear');
    }
  }
});

test('the island lake chooses cardinal directions in landscape and vertical in portrait', async ({ page }) => {
  await page.goto('/');
  await opened(page);
  for (const viewport of [{ width: 1280, height: 720 }, { width: 720, height: 1280 }]) {
    await page.setViewportSize(viewport);
    const directions = await page.evaluate(() => {
      const originalRandom = Math.random;
      const rolls = innerWidth >= innerHeight
        ? [0.01, 0.26, 0.51, 0.76]
        : [0.1, 0.8];
      try {
        return rolls.map(roll => {
          Math.random = () => roll;
          enterMenuWorld('islands');
          const water = game.waterTiles.map(tile => [Math.floor(tile.x / TILE_SIZE), Math.floor(tile.y / TILE_SIZE)]);
          const minX = Math.min(...water.map(([x]) => x)), maxX = Math.max(...water.map(([x]) => x));
          const minY = Math.min(...water.map(([, y]) => y)), maxY = Math.max(...water.map(([, y]) => y));
          const hall = [Math.floor(townHall.x / TILE_SIZE), Math.floor(townHall.y / TILE_SIZE)];
          const far = game.berryBushes.reduce((sum, bush) => [
            sum[0] + bush.x / TILE_SIZE / game.berryBushes.length,
            sum[1] + bush.y / TILE_SIZE / game.berryBushes.length
          ], [0, 0]);
          const direction = maxX - minX + 1 === 5
            ? [Math.sign(far[0] - hall[0]), 0]
            : [0, Math.sign(far[1] - hall[1])];
          const hallCells = new Set([
            `${hall[0] - 1},${hall[1] - 1}`, `${hall[0]},${hall[1] - 1}`,
            `${hall[0] - 1},${hall[1]}`, `${hall[0]},${hall[1]}`
          ]);
          const resourceOverlaps = Object.entries(GAME_CONFIG.mapResources).flatMap(([kind, definition]) =>
            (game[definition.list] || []).filter(resource =>
              hallCells.has(`${Math.floor(resource.x / TILE_SIZE)},${Math.floor(resource.y / TILE_SIZE)}`)
            ).map(() => kind)
          );
          return { direction, resourceOverlaps };
        });
      } finally {
        Math.random = originalRandom;
      }
    });
    const actual = new Set(directions.map(({ direction: [x, y] }) => `${x},${y}`));
    expect(directions.every(({ resourceOverlaps }) => resourceOverlaps.length === 0)).toBe(true);
    if (viewport.width >= viewport.height) {
      expect(actual).toEqual(new Set(['1,0', '-1,0', '0,1', '0,-1']));
    } else {
      expect(actual).toEqual(new Set(['0,1', '0,-1']));
    }
  }
});

test('lake scene regrowth runs twice as fast on a free far-shore tile', async ({ page }) => {
  await page.goto('/');
  await opened(page);
  const result = await page.evaluate(() => {
    enterMenuWorld('islands');
    const harvested = game.berryBushes.pop();
    game.worldSeed = createWorldSeed('lake-regrowth-test');
    scheduleRespawn('berry_bush', harvested.x, harvested.y);
    const lakeDelay = game.pendingRespawns.at(-1).timer;
    const countBefore = game.berryBushes.length + game.grassList.length;
    tickMenuScene(lakeDelay - 0.1);
    const countBeforeRespawn = game.berryBushes.length + game.grassList.length;
    tickMenuScene(0.2);
    const countAfterRespawn = game.berryBushes.length + game.grassList.length;
    game.pendingRespawns.length = 0;
    game.menuScene = 'hunt';
    game.worldSeed = createWorldSeed('lake-regrowth-test');
    scheduleRespawn('berry_bush');
    return { lakeDelay, otherSceneDelay: game.pendingRespawns.at(-1).timer, countBefore, countBeforeRespawn, countAfterRespawn };
  });
  expect(result.lakeDelay * 2).toBe(result.otherSceneDelay);
  expect(result.countBeforeRespawn).toBe(result.countBefore);
  expect(result.countAfterRespawn).toBe(result.countBefore + 1);
});

test('far-shore resources refill after all are collected', async ({ page }) => {
  await page.goto('/');
  await opened(page);
  const result = await page.evaluate(() => {
    enterMenuWorld('islands');
    const resourceCount = () => game.berryBushes.length + game.grassList.length;
    const initialCount = resourceCount();
    const threshold = Math.max(1, initialCount);
    for (let i = 0; i < threshold; i++) {
      const kind = game.berryBushes.length ? 'berry_bush' : 'grass';
      const list = game[GAME_CONFIG.mapResources[kind].list];
      const harvested = list.shift();
      scheduleRespawn(kind, harvested.x, harvested.y);
    }
    const afterHarvests = resourceCount();
    for (let i = 0; i < threshold - 1; i++) {
      game.settlers[0].carrying = { type: 'berries', amount: 2, loads: 1 };
      tickMenuScene(0);
      game.settlers[0].carrying = null;
      tickMenuScene(0);
    }
    const beforeThreshold = resourceCount();
    game.settlers[0].carrying = { type: 'berries', amount: 2, loads: 1 };
    tickMenuScene(0);
    game.settlers[0].carrying = null;
    tickMenuScene(0);
    const beaches = new Set(game.beachTiles.map(tile => `${tile.x},${tile.y}`));
    const replenished = [...game.berryBushes, ...game.grassList];
    return {
      initialCount, threshold, afterHarvests, beforeThreshold, finalCount: resourceCount(),
      pending: game.pendingRespawns.length,
      noBeachResources: replenished.every(resource => !beaches.has(`${resource.x},${resource.y}`))
    };
  });
  expect(result.afterHarvests).toBe(result.initialCount - result.threshold);
  expect(result.beforeThreshold).toBe(result.afterHarvests);
  expect(result.finalCount).toBe(result.initialCount);
  expect(result.pending).toBe(0);
  expect(result.noBeachResources).toBe(true);
});

test('the island scene fits a narrow mobile viewport with both shores visible', async ({ page }) => {
  await page.goto('/');
  await opened(page);
  for (const viewport of [{ width: 320, height: 568 }, { width: 568, height: 320 }]) {
    await page.setViewportSize(viewport);
    const bounds = await page.evaluate(() => {
      enterMenuWorld('islands');
      const view = canvas.getBoundingClientRect(), scale = menuWorld.viewScale;
      const centerX = view.left + view.width / 2, centerY = view.top + view.height / 2;
      const points = [
        { x: townHall.x, y: townHall.y, r: 35 },
        ...game.buildings.filter(building => building.type === 'dock').map(({ x, y }) => ({ x, y, r: 20 })),
        ...game.settlers.map(({ x, y }) => ({ x, y, r: 15 })),
        ...game.berryBushes.map(({ x, y }) => ({ x, y, r: 14 })),
        ...game.grassList.map(({ x, y }) => ({ x, y, r: 8 })),
        ...game.pebbles.map(({ x, y }) => ({ x, y, r: 8 })),
        ...game.sticks.map(({ x, y }) => ({ x, y, r: 8 })),
        ...game.trees.filter(tree => tree.palm).map(({ x, y }) => ({ x, y, r: 20 }))
      ];
      const screenPoints = points.map(({ x, y, r }) => ({
        left: centerX + (x - camera.x) * scale - r * scale,
        right: centerX + (x - camera.x) * scale + r * scale,
        top: centerY + (y - camera.y) * scale - r * scale,
        bottom: centerY + (y - camera.y) * scale + r * scale
      }));
      const waterGrid = game.waterTiles.map(tile => [Math.floor(tile.x / TILE_SIZE), Math.floor(tile.y / TILE_SIZE)]);
      const minX = Math.min(...waterGrid.map(([x]) => x)), maxX = Math.max(...waterGrid.map(([x]) => x));
      const minY = Math.min(...waterGrid.map(([, y]) => y)), maxY = Math.max(...waterGrid.map(([, y]) => y));
      const hallGrid = [Math.floor(townHall.x / TILE_SIZE), Math.floor(townHall.y / TILE_SIZE)];
      const farGrid = [Math.floor(game.berryBushes[1].x / TILE_SIZE), Math.floor(game.berryBushes[1].y / TILE_SIZE)];
      const direction = maxX - minX + 1 === 5
        ? [Math.sign(farGrid[0] - hallGrid[0]), 0]
        : maxY - minY + 1 === 5
          ? [0, Math.sign(farGrid[1] - hallGrid[1])]
          : [Math.sign(farGrid[0] - hallGrid[0]), Math.sign(farGrid[1] - hallGrid[1])];
      const project = ([x, y]) => x * direction[0] + y * direction[1];
      const waterProjection = waterGrid.map(project);
      const minProjection = Math.min(...waterProjection), maxProjection = Math.max(...waterProjection);
      const sideOf = point => project(point) < minProjection ? 'before'
        : project(point) > maxProjection ? 'after' : 'water';
      return {
        scale,
        direction,
        lakeLayers: maxProjection - minProjection + 1,
        water: { columns: maxX - minX + 1, rows: maxY - minY + 1 },
        shoreSides: [hallGrid, farGrid].map(sideOf),
        bounds: {
          left: Math.min(...screenPoints.map(point => point.left)),
          right: Math.max(...screenPoints.map(point => point.right)),
          top: Math.min(...screenPoints.map(point => point.top)),
          bottom: Math.max(...screenPoints.map(point => point.bottom))
        },
        viewport: { left: view.left, right: view.right, top: view.top, bottom: view.bottom }
      };
    });
    expect(bounds.scale).toBeGreaterThan(0);
    expect(bounds.scale).toBeLessThanOrEqual(1.6);
    expect(bounds.direction).not.toEqual([0, 0]);
    if (viewport.width < viewport.height) {
      expect(bounds.direction[0]).toBe(0);
      expect(Math.abs(bounds.direction[1])).toBe(1);
      expect(bounds.water.rows).toBe(5);
      expect(bounds.water.columns).toBeGreaterThan(5);
    } else {
      expect(bounds.lakeLayers).toBe(5);
      if (bounds.direction[0]) {
        expect(bounds.water.columns).toBe(5);
        expect(bounds.water.rows).toBeGreaterThan(5);
      } else {
        expect(bounds.water.rows).toBe(5);
        expect(bounds.water.columns).toBeGreaterThan(5);
      }
    }
    expect(bounds.shoreSides).toEqual(['before', 'after']);
    expect(bounds.bounds.left).toBeGreaterThanOrEqual(bounds.viewport.left);
    expect(bounds.bounds.right).toBeLessThanOrEqual(bounds.viewport.right);
    expect(bounds.bounds.top).toBeGreaterThanOrEqual(bounds.viewport.top);
    expect(bounds.bounds.bottom).toBeLessThanOrEqual(bounds.viewport.bottom);
  }
});

test('all menu scenes roll grassland or savanna and the farm remains unobstructed', async ({ page }) => {
  await page.goto('/');
  await opened(page);
  const result = await page.evaluate(() => {
    const withRoll = (scene, value) => {
      const random = Math.random;
      try {
        Math.random = () => { Math.random = random; return value; };
        enterMenuWorld(scene);
        return menuWorld.terrain;
      } finally { Math.random = random; }
    };
    const rolls = [[0.25, 'grassland'], [0.75, 'savanna']];
    const choices = Object.fromEntries(MENU_SCENES.map(scene =>
      [scene, rolls.map(([value]) => withRoll(scene, value))]
    ));
    withRoll('farm', 0.75);
    const savanna = new Set(game.savannaTiles.map(tile => `${Math.floor(tile.x / TILE_SIZE)},${Math.floor(tile.y / TILE_SIZE)}`));
    const onSavanna = (x, y) => {
      const gx = Math.floor(x / TILE_SIZE), gy = Math.floor(y / TILE_SIZE);
      return savanna.has(`${gx},${gy}`);
    };
    const fieldClear = farmZones.every(zone => !Object.values(GAME_CONFIG.mapResources).some(definition =>
      (game[definition.list] || []).some(resource =>
        Math.floor(resource.x / TILE_SIZE) === Math.floor(zone.x / TILE_SIZE) &&
        Math.floor(resource.y / TILE_SIZE) === Math.floor(zone.y / TILE_SIZE)
      )
    ));
    return {
      choices,
      farm: {
        terrain: menuWorld.terrain,
        desertTiles: game.desertTiles.length,
        savannaTiles: game.savannaTiles.length,
        totalTiles: game.COLS * game.ROWS,
        waterOnSavanna: waterTiles.every(tile => onSavanna(tile.x, tile.y)),
        plotsOnSavanna: farmZones.every(zone => onSavanna(zone.x, zone.y)),
        warehouseOnSavanna: onSavanna(townHall.x, townHall.y),
        fieldClear
      }
    };
  });
  for (const scene of ['hunt', 'fishing', 'fight', 'farm', 'demon', 'graveyard', 'islands']) {
    expect(result.choices[scene]).toEqual(['grassland', 'savanna']);
  }
  expect(result.farm).toEqual({
    terrain: 'savanna', desertTiles: 0, savannaTiles: result.farm.totalTiles, totalTiles: result.farm.totalTiles,
    waterOnSavanna: true, plotsOnSavanna: true, warehouseOnSavanna: true, fieldClear: true
  });
});

test('the menu farm keeps working when Endless is set to the undead', async ({ page }) => {
  await page.goto('/');
  await opened(page);
  const result = await page.evaluate(() => {
    setSideFaction('player', 'undead');
    enterMenuWorld('farm');
    for (let f = 0; f < 60 * 30; f++) stepGame(1 / 60);
    const scene = {
      configuredFaction: sides.player.faction,
      sceneFaction: getPlayerFaction().id,
      planted: farmPlots.length + blueprints.filter(b => b.type === 'wheat').length,
      cropNeedsBones: !!GAME_CONFIG.buildings.wheat.cost.bones
    };
    resetGame();
    return {
      ...scene,
      newGameFaction: getPlayerFaction().id,
      newGameCropNeedsBones: !!GAME_CONFIG.buildings.wheat.cost.bones
    };
  });
  expect(result.configuredFaction).toBe('undead');
  expect(result.sceneFaction).toBe('humans');
  expect(result.planted).toBeGreaterThan(0);
  expect(result.cropNeedsBones).toBe(false);
  expect(result.newGameFaction).toBe('undead');
  expect(result.newGameCropNeedsBones).toBe(true);
});

test('menu hunt boars and fishing grass reappear faster', async ({ page }) => {
  await page.goto('/');
  await opened(page);
  const result = await page.evaluate(() => {
    enterMenuWorld('hunt');
    game.settlers.splice(0);
    game.boars.splice(0);
    game.boarRespawnTimer = 25;
    for (let frame = 0; frame < 60 * 9; frame++) stepGame(1 / 60);
    const boarsAfter = game.boars.length;

    enterMenuWorld('fishing');
    game.settlers.splice(0);
    game.grassList.splice(0);
    game.pendingRespawns.splice(0);
    scheduleRespawn('grass');
    const grassDelay = game.pendingRespawns[0].timer;
    for (let frame = 0; frame < 60 * 9; frame++) stepGame(1 / 60);
    return { boarsAfter, grassDelay, grassAfter: game.grassList.length };
  });
  expect(result.boarsAfter).toBeGreaterThan(0);
  expect(result.grassDelay).toBeLessThanOrEqual(8);
  expect(result.grassAfter).toBeGreaterThan(0);
});

test('graveyard menu scene has ghosts and a necromancer working its graves', async ({ page }) => {
  await page.goto('/');
  await opened(page);
  const result = await page.evaluate(() => {
    const random = Math.random;
    try {
      Math.random = () => { Math.random = random; return 0.9; };
      enterMenuWorld('graveyard');
    } finally { Math.random = random; }
    const initial = {
      scene: menuWorld.scene,
      faction: getPlayerFaction().id,
      playerColorInPalette: GAME_CONFIG.factionColors.includes(menuWorld.playerColor),
      hall: getPlayerFaction().hall,
      desertTiles: game.desertTiles.length,
      savannaTiles: game.savannaTiles.length,
      totalTiles: game.COLS * game.ROWS,
      cacti: game.cacti.length,
      pebbles: game.pebbles.length,
      trees: game.trees.length,
      grass: game.grassList.length,
      graves: buildings.filter(building => building.type === 'grave').length,
      gravesHavePassages: buildings.filter(building => building.type === 'grave').every((grave, i, graves) =>
        graves.slice(i + 1).every(other =>
          Math.max(Math.abs(Math.floor(grave.x / TILE_SIZE) - Math.floor(other.x / TILE_SIZE)),
            Math.abs(Math.floor(grave.y / TILE_SIZE) - Math.floor(other.y / TILE_SIZE))) > 1
        )
      ),
      resourceOverlaps: buildings.filter(building => building.type === 'grave').flatMap(grave => {
        const gx = Math.floor(grave.x / TILE_SIZE), gy = Math.floor(grave.y / TILE_SIZE);
        return Object.values(GAME_CONFIG.mapResources).flatMap(definition =>
          (game[definition.list] || []).filter(resource =>
            Math.floor(resource.x / TILE_SIZE) === gx && Math.floor(resource.y / TILE_SIZE) === gy
          ).map(() => definition.list)
        );
      }),
      necromancers: settlers.filter(settler => settler.tool === 'necro_staff').length,
      necromancerType: settlers.find(settler => settler.tool === 'necro_staff')?.type,
      soulLantern: !!settlers.find(settler => settler.tool === 'necro_staff')?.soul_lantern,
      ghosts: settlers.filter(settler => settler.type === 'ghost').length,
      bones: stock.bones,
      rot: stock.rot
    };
    for (let frame = 0; frame < 60 * 30; frame++) stepGame(1 / 60);
    const necromancer = settlers.find(settler => settler.tool === 'necro_staff');
    const ghost = settlers.find(settler => settler.type === 'ghost');
    const restingGraves = buildings.filter(building => building.type === 'grave' && building.rest > 0).length;
    const graves = buildings.filter(building => building.type === 'grave');
    necromancer.graveTarget = null;
    necromancer.lastGraveTarget = graves[0];
    for (const grave of graves) grave.rest = 100;
    stepGame(1 / 60);
    return {
      ...initial,
      ghostEscortsNecromancer: ghost?.escort === necromancer,
      bonesAfter: stock.bones,
      rotAfter: stock.rot,
      restingGraves,
      worksRestingGrave: necromancer.graveTarget?.rest > 0,
      avoidsLastGrave: necromancer.graveTarget !== graves[0]
    };
  });
  expect(result).toMatchObject({
    scene: 'graveyard', faction: 'undead', playerColorInPalette: true,
    hall: 'graveyard', graves: 8, gravesHavePassages: true, resourceOverlaps: [],
    cacti: 0, pebbles: 0, trees: 7, grass: 7,
    necromancers: 1, necromancerType: 'zombie', soulLantern: true,
    ghosts: 1, ghostEscortsNecromancer: true, bones: 0, rot: 0,
    worksRestingGrave: true, avoidsLastGrave: true
  });
  expect(result.desertTiles).toBe(0);
  expect(result.savannaTiles).toBe(result.totalTiles);
  expect(result.bonesAfter).toBeGreaterThan(0);
  expect(result.rotAfter).toBeGreaterThan(0);
  expect(result.restingGraves).toBeGreaterThan(1);
});

test("graveyard outpost does not display the necromancer's stored resources", async ({ page }) => {
  await page.goto('/');
  await opened(page);
  const drawnIcons = await page.evaluate(() => {
    enterMenuWorld('graveyard');
    stock.bones = 10;
    stock.rot = 10;
    const drawImage = ctx.drawImage;
    let count = 0;
    try {
      ctx.drawImage = () => { count++; };
      drawStoreContents();
      return count;
    } finally {
      ctx.drawImage = drawImage;
    }
  });
  expect(drawnIcons).toBe(0);
});

test('the fight: zombies keep coming; a tapped one falls; the squad gone, a new one comes (#256)', async ({ page }) => {
  await page.goto('/');
  await opened(page);
  expect(await page.evaluate(() => { enterMenuWorld('fight'); return game.menuScene; })).toBe('fight');
  const arrivals = await page.evaluate(() => {
    let waitedOutsideView = false, enteredView = false;
    const width = canvas.width / screenPixelRatio / MENU_WORLD.cssScale;
    const height = canvas.height / screenPixelRatio / MENU_WORLD.cssScale;
    for (let frame = 0; frame < 60 * 12; frame++) {
      stepGame(1 / 60);
      waitedOutsideView ||= enemies.some(enemy => enemy.menuStaged &&
        (Math.abs(enemy.x - camera.x) > width / 2 || Math.abs(enemy.y - camera.y) > height / 2));
      enteredView ||= enemies.some(enemy => !enemy.menuStaged &&
        Math.abs(enemy.x - camera.x) <= width / 2 && Math.abs(enemy.y - camera.y) <= height / 2);
    }
    return { spawned: enemies.length > 0, waitedOutsideView, enteredView };
  });
  expect(arrivals).toEqual({ spawned: true, waitedOutsideView: true, enteredView: true });
  // a zombie tapped (one put under the tap)
  await page.evaluate(() => {
    isPaused = true;
    const en = enemies[0] || createConfiguredEnemy({ x: camera.x, y: camera.y }, 'undead_zombie');
    if (!enemies.includes(en)) enemies.push(en);
    en.x = camera.x; en.y = camera.y;
  });
  await page.evaluate(() => { menuWorldTap(...(() => { const rect = canvas.getBoundingClientRect(); return [rect.left + rect.width / 2, rect.top + rect.height / 2]; })()); });
  expect(await page.evaluate(() => enemies.filter(en => en.hp <= 0).length)).toBeGreaterThan(0);
  // all fall: a new squad a moment later, the dead cleared
  const back = await page.evaluate(() => {
    enterMenuWorld('fight'); // reset random combat casualties before checking the respawn
    isPaused = false;
    settlers.forEach(s => { s.hp = 0; });
    let gone = false;
    for (let f = 0; f < 60 * 5; f++) { stepGame(1 / 60); if (!settlers.length) gone = true; }
    return { gone, settlers: settlers.length, corpses: corpses.length };
  });
  expect(back).toEqual({ gone: true, settlers: 3, corpses: 0 });
});

test('menu fight squads grow with player levels and demon levels', async ({ page }) => {
  await page.goto('/');
  await opened(page);
  const result = await page.evaluate(async () => {
    const { setUnitExperience } = await import('/js/domains/colony/settlers/index.js');
    enterMenuWorld('fight');
    const spawnZombieGroup = () => {
      enemies = [];
      menuWorld.fight.next = 0;
      stepGame(1 / 60);
      return enemies.length;
    };
    setUnitExperience(settlers[0], 10, 'melee');
    const oneLevel = spawnZombieGroup();
    setUnitExperience(settlers[1], 10, 'melee');
    const twoLevels = spawnZombieGroup();
    setUnitExperience(settlers[0], 25, 'melee');
    const threeLevels = spawnZombieGroup();

    enterMenuWorld('demon');
    const demon = settlers[0];
    const spawnDemonGroup = () => {
      const random = Math.random;
      try {
        Math.random = () => 0;
        enemies = [];
        menuWorld.demonFight.awaitingMeal = false;
        menuWorld.demonFight.next = 0;
        stepGame(1 / 60);
        return enemies.length;
      } finally { Math.random = random; }
    };
    setUnitExperience(demon, 10, 'melee');
    const demonLevelTwo = spawnDemonGroup();
    setUnitExperience(demon, 25, 'melee');
    const demonLevelThree = spawnDemonGroup();
    return { oneLevel, twoLevels, threeLevels, demonLevelTwo, demonLevelThree };
  });
  expect(result).toEqual({ oneLevel: 2, twoLevels: 2, threeLevels: 3, demonLevelTwo: 5, demonLevelThree: 7 });
});

test('destroyed fight outpost is restored when the scene restarts', async ({ page }) => {
  await page.goto('/');
  await opened(page);
  const result = await page.evaluate(() => {
    enterMenuWorld('fight');
    settlers.length = 0;
    townHall.hp = 1;
    const attacker = createConfiguredEnemy({ x: townHall.x + 25, y: townHall.y }, 'undead_zombie');
    attacker.speed = 0;
    enemies.push(attacker);
    for (let frame = 0; frame < 60 * 2 && townHall.hp > 0; frame++) stepGame(1 / 60);
    const destroyed = townHall.hp <= 0;
    for (let frame = 0; frame < 60 * 4; frame++) stepGame(1 / 60);
    return { destroyed, hp: townHall.hp, maxHp: townHall.maxHp, settlers: settlers.length, enemies: enemies.length };
  });
  expect(result.destroyed).toBe(true);
  expect(result).toMatchObject({ hp: 300, maxHp: 300, settlers: 3, enemies: 0 });
});

test('damaged menu outpost has contained damage marks and a nearby health bar', async ({ page }) => {
  await page.goto('/');
  await opened(page);
  const result = await page.evaluate(async () => {
    const { drawDamage, drawMenuOutpostHealthBar } = await import('/js/domains/economy/building/building.draw.js');
    enterMenuWorld('fight');
    townHall.hp = townHall.maxHp / 2;
    const fills = [];
    const fillRect = ctx.fillRect;
    ctx.fillRect = function (x, y, width, height) {
      fills.push([x, y, width, height]);
      return fillRect.call(this, x, y, width, height);
    };
    try { drawMenuOutpostHealthBar(); }
    finally { ctx.fillRect = fillRect; }

    const path = [];
    let damageClip;
    const beginPath = ctx.beginPath, moveTo = ctx.moveTo, lineTo = ctx.lineTo, clip = ctx.clip;
    ctx.beginPath = function () { path.length = 0; return beginPath.call(this); };
    ctx.moveTo = function (x, y) { path.push([x, y]); return moveTo.call(this, x, y); };
    ctx.lineTo = function (x, y) { path.push([x, y]); return lineTo.call(this, x, y); };
    ctx.clip = function () { damageClip = path.slice(); return clip.call(this); };
    try { drawDamage(150, 130, 20, 0.2, 'outpost-human'); }
    finally {
      ctx.beginPath = beginPath; ctx.moveTo = moveTo; ctx.lineTo = lineTo; ctx.clip = clip;
    }
    return { fills, damageClip, x: townHall.x, y: townHall.y };
  });
  expect(result.fills).toEqual([
    [result.x - 24, result.y - 38, 48, 6],
    [result.x - 24, result.y - 38, 24, 6]
  ]);
  expect(result.damageClip).toEqual([[133, 117], [136, 113], [164, 113], [167, 117], [167, 144], [166, 146], [134, 146], [133, 144]]);
});

test('menu scenes use random distinct side colours and their fixed difficulties', async ({ page }) => {
  await page.goto('/');
  await opened(page);
  const { palette, baseHp, scenes } = await page.evaluate(() => ({
    palette: GAME_CONFIG.factionColors,
    baseHp: GAME_CONFIG.settlerTypes.normal.hp,
    scenes: MENU_SCENES.map(scene => {
      enterMenuWorld(scene);
      const enemy = createConfiguredEnemy({ x: townHall.x, y: townHall.y }, 'raider_archer');
      return {
        scene,
        playerColor: getSettlerColor(),
        enemyColor: getEnemyColor(null),
        enemyHp: enemy.maxHp,
        hallHp: townHall.hp,
        hallMaxHp: townHall.maxHp
      };
    })
  }));
  for (const scene of scenes) {
    expect(palette).toContain(scene.playerColor);
    expect(palette).toContain(scene.enemyColor);
    expect(scene.playerColor).not.toBe(scene.enemyColor);
    expect(scene.enemyHp).toBeCloseTo(baseHp * 0.75);
    const hp = scene.scene === 'fight' || scene.scene === 'demon' ? 300 : Infinity;
    expect(scene.hallHp).toBe(hp);
    expect(scene.hallMaxHp).toBe(hp);
  }
});

test('graveyard scene chooses its faction colour from the menu palette', async ({ page }) => {
  await page.goto('/');
  await opened(page);
  const result = await page.evaluate(() => {
    const colorFor = value => {
      const random = Math.random;
      try {
        Math.random = () => value;
        enterMenuWorld('hunt');
        enterMenuWorld('graveyard');
        return menuWorld.playerColor;
      } finally { Math.random = random; }
    };
    return {
      palette: GAME_CONFIG.factionColors,
      first: colorFor(0.1),
      second: colorFor(0.9)
    };
  });
  expect(result.palette).toContain(result.first);
  expect(result.palette).toContain(result.second);
  expect(result.first).not.toBe(result.second);
});

test('only the zombie and demon scenes allow tapping enemies to defeat them', async ({ page }) => {
  await page.goto('/');
  await opened(page);
  const result = await page.evaluate(() => {
    const tapEnemy = enemy => {
      enemy.x = camera.x;
      enemy.y = camera.y;
      const rect = canvas.getBoundingClientRect();
      menuWorldTap(rect.left + rect.width / 2, rect.top + rect.height / 2);
      return enemy.hp;
    };
    enterMenuWorld('demon');
    const human = createConfiguredEnemy({ x: camera.x, y: camera.y }, 'raider');
    enemies.push(human);
    const humanAfterTap = tapEnemy(human);
    return { humanAfterTap };
  });
  expect(result.humanAfterTap).toBe(0);
});

test('the demon keeps fighting until all attackers are defeated', async ({ page }) => {
  await page.goto('/');
  await opened(page);
  const result = await page.evaluate(() => {
    enterMenuWorld('demon');
    const demon = settlers[0];
    const attackers = [
      createConfiguredEnemy({ x: demon.x + 140, y: demon.y }, 'raider'),
      createConfiguredEnemy({ x: demon.x + 300, y: demon.y }, 'raider_archer')
    ];
    attackers.forEach(enemy => {
      enemy.attackTarget = demon;
      enemy.menuThreat = true;
      enemy.speed = 0;
      enemy.damage = 0;
      enemy.attackCooldown = 1000;
      enemies.push(enemy);
    });
    let prematurePatrol = false;
    for (let frame = 0; frame < 60 * 30; frame++) {
      stepGame(1 / 60);
      if (attackers.some(enemy => enemy.hp > 0) && demon.patrolTarget) prematurePatrol = true;
      if (attackers.every(enemy => enemy.hp <= 0)) break;
    }
    return {
      allDefeated: attackers.every(enemy => enemy.hp <= 0),
      prematurePatrol,
      demonAlive: demon.hp > 0
    };
  });
  expect(result.allDefeated).toBe(true);
  expect(result.prematurePatrol).toBe(false);
  expect(result.demonAlive).toBe(true);
});

test('the menu demon drops butchering as soon as a new group attacks', async ({ page }) => {
  await page.goto('/');
  await opened(page);
  const result = await page.evaluate(() => {
    enterMenuWorld('demon');
    const demon = settlers[0];
    const corpse = { x: demon.x + 10, y: demon.y, radius: 11 };
    game.corpses = [corpse];
    Object.assign(demon, {
      butcherTarget: corpse, butcherTimer: 1, working: 0.1, workKind: 'butcher'
    });
    const attacker = createConfiguredEnemy({ x: demon.x + 100, y: demon.y }, 'raider');
    Object.assign(attacker, { menuThreat: true, attackTarget: demon, speed: 0, damage: 0 });
    game.enemies = [attacker];
    tickSettlers(1 / 60);
    return {
      fighting: demon.activity === 'fightEnemies',
      butcherTarget: demon.butcherTarget,
      butcherTimer: demon.butcherTimer,
      workKind: demon.workKind
    };
  });
  expect(result).toEqual({ fighting: true, butcherTarget: null, butcherTimer: 0, workKind: null });
});

test('demons do not butcher boar skeletons anywhere in the game', async ({ page }) => {
  await page.goto('/');
  await opened(page);
  const result = await page.evaluate(async () => {
    const { tendCorpses, reserveCorpseMeals } = await import('/js/domains/factions/demons/demons.camp.js');
    const { createSettlerTick } = await import('/js/domains/colony/settlers/settlers.behaviours.js');
    enterMenuWorld('demon');
    const demon = settlers[0];
    demon.hp = demon.maxHp - 10;
    game.gameMode = 'endless';
    sides.player.faction = 'demons';
    const skeleton = { x: demon.x + 10, y: demon.y, radius: 11, side: 'neutral', kind: 'boar', boarSkeleton: true };
    game.corpses = [skeleton];
    const tick = createSettlerTick(1 / 60);
    const reservedAsMeal = reserveCorpseMeals(tick).has(demon);
    const tookAction = tendCorpses(demon, tick);
    return {
      reservedAsMeal,
      tookAction,
      corpseRemains: game.corpses.includes(skeleton),
      butcherTarget: demon.butcherTarget || null,
      workKind: demon.workKind || null
    };
  });
  expect(result).toEqual({
    reservedAsMeal: false, tookAction: false, corpseRemains: true, butcherTarget: null, workKind: null
  });
});

test('the menu demon stops eating or butchering after a distant archer hits it', async ({ page }) => {
  await page.goto('/');
  await opened(page);
  const result = await page.evaluate(() => {
    const runCase = mode => {
      enterMenuWorld('demon');
      const demon = settlers[0];
      const corpse = { x: demon.x + 10, y: demon.y, radius: 11 };
      game.corpses = [corpse];
      if (mode === 'butcher') {
        Object.assign(demon, { butcherTarget: corpse, butcherTimer: 1, working: 0.1, workKind: 'butcher' });
      } else {
        demon.hp = demon.maxHp - 10;
        demon.eatTimer = 1;
      }
      const archer = createConfiguredEnemy({ x: demon.x + 220, y: demon.y }, 'raider_archer');
      Object.assign(archer, { menuThreat: true, attackTarget: demon, speed: 0, damage: 0 });
      game.enemies = [archer];
      damageSettler(demon, 1, archer);
      tickSettlers(1 / 60);
      return {
        fighting: demon.activity === 'fightEnemies',
        corpseStillThere: game.corpses.includes(corpse),
        butcherTarget: demon.butcherTarget || null,
        butcherTimer: demon.butcherTimer || 0,
        workKind: demon.workKind || null,
        eatTimer: demon.eatTimer || 0
      };
    };
    return { butchering: runCase('butcher'), eating: runCase('eat') };
  });
  expect(result).toEqual({
    butchering: {
      fighting: true, corpseStillThere: true,
      butcherTarget: null, butcherTimer: 0, workKind: null, eatTimer: 0
    },
    eating: {
      fighting: true, corpseStillThere: true,
      butcherTarget: null, butcherTimer: 0, workKind: null, eatTimer: 0
    }
  });
});

test('the menu zombies target the nearest player character rather than the closer outpost', async ({ page }) => {
  await page.goto('/');
  await opened(page);
  const result = await page.evaluate(async () => {
    const { tickEnemy } = await import('/js/domains/conflict/waves/waves.behaviours.js');
    enterMenuWorld('fight');
    const hall = townHall;
    const nearest = createSettler('normal', 9001, hall.x - 180, hall.y);
    const farther = createSettler('normal', 9002, hall.x - 280, hall.y);
    game.settlers = [nearest, farther];
    const zombie = createConfiguredEnemy({ x: hall.x + 100, y: hall.y }, 'undead_zombie');
    zombie.speed = 0;
    game.enemies = [zombie];
    tickEnemy(zombie, 1 / 60);
    return { selectedNearestCharacter: zombie.attackTarget === nearest, selectedOutpost: zombie.attackTarget === hall };
  });
  expect(result).toEqual({ selectedNearestCharacter: true, selectedOutpost: false });
});

test('the demon waits near the outpost until the whole group enters view', async ({ page }) => {
  await page.goto('/');
  await opened(page);
  const result = await page.evaluate(() => {
    enterMenuWorld('demon');
    const demon = settlers[0];
    let sawStagedGroup = false, sawStagedOutsideView = false, maxDistanceWhileStaged = 0;
    let groupVisibleBeforeFight = false, allStayedInsideView = true;
    for (let frame = 0; frame < 60 * 30; frame++) {
      stepGame(1 / 60);
      const living = enemies.filter(enemy => enemy.hp > 0);
      if (living.length && living.some(enemy => enemy.menuStaged)) {
        sawStagedGroup = true;
        const width = canvas.width / screenPixelRatio / MENU_WORLD.cssScale;
        const height = canvas.height / screenPixelRatio / MENU_WORLD.cssScale;
        sawStagedOutsideView = sawStagedOutsideView || living.some(enemy => enemy.menuStaged &&
          (Math.abs(enemy.x - camera.x) > width / 2 || Math.abs(enemy.y - camera.y) > height / 2));
        maxDistanceWhileStaged = Math.max(maxDistanceWhileStaged, Math.hypot(demon.x - townHall.x, demon.y - townHall.y));
      }
      if (living.length && living.every(enemy => !enemy.menuStaged)) {
        const width = canvas.width / screenPixelRatio / MENU_WORLD.cssScale;
        const height = canvas.height / screenPixelRatio / MENU_WORLD.cssScale;
        const margin = unit => unit.radius + 24;
        groupVisibleBeforeFight = living.every(enemy =>
          Math.abs(enemy.x - camera.x) <= width / 2 - margin(enemy) &&
          Math.abs(enemy.y - camera.y) <= height / 2 - margin(enemy));
        for (let fightFrame = 0; fightFrame < 60 * 10; fightFrame++) {
          stepGame(1 / 60);
          const fighters = [...settlers, ...enemies].filter(unit => unit.hp > 0);
          allStayedInsideView = allStayedInsideView && fighters.every(unit =>
            Math.abs(unit.x - camera.x) <= width / 2 - margin(unit) &&
            Math.abs(unit.y - camera.y) <= height / 2 - margin(unit));
        }
        break;
      }
    }
    return { sawStagedGroup, sawStagedOutsideView, maxDistanceWhileStaged, groupVisibleBeforeFight, allStayedInsideView };
  });
  expect(result.sawStagedGroup).toBe(true);
  expect(result.sawStagedOutsideView).toBe(true);
  expect(result.maxDistanceWhileStaged).toBeLessThan(200);
  expect(result.groupVisibleBeforeFight).toBe(true);
  expect(result.allStayedInsideView).toBe(true);
});

test('demon reinforcements choose an entry tile clear of trees and stones', async ({ page }) => {
  await page.goto('/');
  await opened(page);
  const result = await page.evaluate(() => {
    enterMenuWorld('demon');
    menuWorld.demonFight.next = 0;
    const width = canvas.width / screenPixelRatio / MENU_WORLD.cssScale;
    const height = canvas.height / screenPixelRatio / MENU_WORLD.cssScale;
    const rawX = camera.x - width / 2 + 64;
    const rawY = camera.y - height / 2 + 64;
    const blockedX = Math.floor(rawX / 30), blockedY = Math.floor(rawY / 30);
    const blockedTiles = [{ x: blockedX, y: blockedY }, { x: blockedX, y: blockedY + 1 }];
    trees.push({ ...trees[0], x: blockedTiles[0].x * 30 + 15, y: blockedTiles[0].y * 30 + 15 });
    boulders.push({ ...boulders[0], x: blockedTiles[1].x * 30 + 15, y: blockedTiles[1].y * 30 + 15 });

    const random = Math.random;
    Math.random = () => 0;
    try { stepGame(1 / 60); } finally { Math.random = random; }
    return {
      groupSpawned: enemies.length > 0,
      blockedTiles,
      targets: enemies.map(enemy => enemy.menuEntryTarget && [Math.floor(enemy.menuEntryTarget.x / 30), Math.floor(enemy.menuEntryTarget.y / 30)]),
      targetsAvoidObjects: enemies.every(enemy => enemy.menuEntryTarget && blockedTiles.every(tile =>
        Math.floor(enemy.menuEntryTarget.x / 30) !== tile.x || Math.floor(enemy.menuEntryTarget.y / 30) !== tile.y))
    };
  });
  expect(result.groupSpawned).toBe(true);
  expect(result.targetsAvoidObjects, JSON.stringify(result)).toBe(true);
});

test('the demon menu scene: full health, varied human waves, and a meal before they return', async ({ page }) => {
  await page.goto('/');
  await opened(page);
  const initial = await page.evaluate(() => {
    enterMenuWorld('demon');
    const demon = settlers[0];
    return {
      scene: menuWorld.scene, playerFaction: getPlayerFaction().id, enemyFaction: getEnemyFaction().id,
      type: demon.type, weapon: demon.weapon, armor: demon.armor, role: demon.role,
      fullHealth: demon.hp === demon.maxHp, enemies: enemies.length, outpostHp: townHall.hp
    };
  });
  expect(initial).toEqual({
    scene: 'demon', playerFaction: 'demons', enemyFaction: 'humans',
    type: 'demon', weapon: 'iron_sword', armor: 'iron', role: 'soldier', fullHealth: true, enemies: 0, outpostHp: 300
  });

  const result = await page.evaluate(() => {
    let sawEating = false, chasedAttacker = false, firstGroup = null, secondGroup = null, patrolDistance = 0, outpostDamaged = false;
    const outpostHp = townHall.hp;
    for (let frame = 0; frame < 60 * 90; frame++) {
      if (settlers[0]?.eatTimer > 0) sawEating = true;
      stepGame(1 / 60);
      const demon = settlers.find(s => s.type === 'demon');
      if (demon?.eatTimer > 0) sawEating = true;
      if (demon?.lastAttacker && enemies.includes(demon.lastAttacker) &&
          game.pathTick - demon.lastAttackedTick < 90 && demon.patrolTarget == null) chasedAttacker = true;
      if (!enemies.length && demon) patrolDistance = Math.max(patrolDistance, Math.hypot(demon.x - townHall.x, demon.y - townHall.y));
      if (townHall.hp < outpostHp) outpostDamaged = true;
      const summarizeGroup = () => ({
        units: enemies.map(enemy => ({ enemyKey: enemy.enemyKey, weapon: enemy.weapon, armor: enemy.armor || null })),
        targetsDemon: enemies.every(enemy => enemy.attackTarget === demon),
        hp: demon.hp, maxHp: demon.maxHp
      });
      if (menuWorld.demonFight.groups === 1 && !firstGroup) firstGroup = summarizeGroup();
      if (menuWorld.demonFight.groups === 2) {
        secondGroup = summarizeGroup();
        for (let extraFrame = 0; extraFrame < 60 * 12; extraFrame++) {
          stepGame(1 / 60);
          if (townHall.hp < outpostHp) outpostDamaged = true;
        }
        break;
      }
    }
    return { sawEating, chasedAttacker, firstGroup, secondGroup, patrolDistance, outpostDamaged };
  });
  const checkGroup = group => {
    expect(group.units.length).toBeGreaterThanOrEqual(3);
    expect(group.units.length).toBeLessThanOrEqual(9);
    expect(group.units.filter(unit => unit.enemyKey === 'raider_medic_club').length).toBeGreaterThanOrEqual(1);
    expect(group.units.filter(unit => unit.enemyKey === 'raider_archer').length).toBeLessThanOrEqual(2);
    expect(group.units.every(unit => unit.weapon !== 'fist')).toBe(true);
    expect(group.units.some(unit => unit.armor === 'leather')).toBe(true);
  };
  expect(result.sawEating).toBe(true);
  expect(result.chasedAttacker).toBe(true);
  expect(result.patrolDistance).toBeGreaterThan(100);
  expect(result.firstGroup).not.toBeNull();
  checkGroup(result.firstGroup);
  expect(result.firstGroup.targetsDemon).toBe(true);
  expect(result.secondGroup).not.toBeNull();
  checkGroup(result.secondGroup);
  expect(result.secondGroup.hp).toBe(result.secondGroup.maxHp);
  expect(result.secondGroup.targetsDemon).toBe(true);
  expect(result.outpostDamaged).toBe(false);
});

test('the menu demon repicks an unreachable patrol point before its next movement tick', async ({ page }) => {
  await page.goto('/');
  await opened(page);
  await page.setViewportSize({ width: 568, height: 320 });
  const result = await page.evaluate(() => {
    enterMenuWorld('demon');
    const demon = settlers[0];
    tickMenuScene(1 / 60);
    const target = demon.patrolTarget;
    const { gx, gy } = getGridPos(target.x, target.y);
    game.ruinWalls.push(...[[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => ({
      x: (gx + dx) * TILE_SIZE + TILE_SIZE / 2,
      y: (gy + dy) * TILE_SIZE + TILE_SIZE / 2
    })));
    resetTileIndex();
    tickMenuScene(1 / 60);
    const planned = demon.patrolTarget && { ...demon.patrolTarget };
    const plannedGrid = planned && getGridPos(planned.x, planned.y);
    const reachable = plannedGrid && getReachSteps(getSettlerReach(demon), plannedGrid.gx, plannedGrid.gy) >= 0;
    tickSettlers(1 / 60);
    return { target, planned, reachable, afterMovement: demon.patrolTarget && { ...demon.patrolTarget } };
  });
  expect(result.reachable).toBe(true);
  expect(result.planned).not.toEqual(result.target);
  expect(result.afterMovement).toEqual(result.planned);
});

test('the menu demon chooses the nearest foe over a distant archer that hit it', async ({ page }) => {
  await page.goto('/');
  await opened(page);
  const result = await page.evaluate(() => {
    enterMenuWorld('demon');
    const demon = settlers[0];
    demon.x = townHall.x - 250;
    demon.y = townHall.y + 150;
    const nearest = createConfiguredEnemy({ x: demon.x + 140, y: demon.y }, 'raider');
    const archer = createConfiguredEnemy({ x: demon.x + 220, y: demon.y }, 'raider_archer');
    for (const enemy of [nearest, archer]) {
      enemy.menuThreat = true;
      enemy.attackTarget = demon;
      game.enemies.push(enemy);
    }
    demon.retaliationTarget = archer;
    demon.retaliationUntil = game.pathTick + 90;
    stepGame(1 / 60);
    return {
      choseNearest: demon.fightTarget === nearest,
      choseArcher: demon.fightTarget === archer
    };
  });
  expect(result).toEqual({ choseNearest: true, choseArcher: false });
});

test('the defeated demon scene keeps humans until it restarts', async ({ page }) => {
  await page.goto('/');
  await opened(page);
  const result = await page.evaluate(() => {
    enterMenuWorld('demon');
    for (let frame = 0; frame < 60 * 3 && !enemies.length; frame++) stepGame(1 / 60);
    const countAtDefeat = enemies.length;
    townHall.hp = 100;
    settlers[0].hp = 0;
    stepGame(1 / 60);
    const countAfterDefeat = enemies.length;
    for (let frame = 0; frame < 60 * 2.5; frame++) stepGame(1 / 60);
    const countDuringLoss = enemies.length;
    const outpostHpDuringLoss = townHall.hp;
    for (let frame = 0; frame < 60; frame++) stepGame(1 / 60);
    return {
      countAtDefeat, countAfterDefeat, countDuringLoss, outpostHpDuringLoss,
      outpostHpAfterRestart: townHall.hp,
      countAfterRestart: enemies.length,
      demonRestored: settlers.some(demon => demon.type === 'demon' && demon.hp === demon.maxHp)
    };
  });
  expect(result.countAtDefeat).toBeGreaterThan(0);
  expect(result.countAfterDefeat).toBe(result.countAtDefeat);
  expect(result.countDuringLoss).toBe(result.countAtDefeat);
  expect(result.outpostHpDuringLoss).toBe(100);
  expect(result.outpostHpAfterRestart).toBe(300);
  expect(result.countAfterRestart).toBe(0);
  expect(result.demonRestored).toBe(true);
});

test('the menu put away to watch, the scene changed there, the menu brought back (#256)', async ({ page }) => {
  await page.goto('/');
  await opened(page);
  await page.evaluate(() => enterMenuWorld('hunt'));
  await expect(page.locator('#menu-eye-box #menu-hide')).toBeVisible();
  expect(await page.locator('#menu-hide').evaluate(button => button.parentElement.id)).toBe('menu-eye-box');
  expect(await page.locator('#menu-eye-box').evaluate(box => getComputedStyle(box).right)).toBe('12px');
  const controlSizes = await page.evaluate(() => {
    const bounds = selector => {
      const { width, height } = document.querySelector(selector).getBoundingClientRect();
      return { width, height };
    };
    return { eye: bounds('#menu-hide'), flag: bounds('#menu-flags .flag-button') };
  });
  // (as big as each other, to a pixel: the menu is zoomed on a bigger screen and rounds a little)
  expect(Math.abs(controlSizes.eye.width - controlSizes.flag.width)).toBeLessThan(1);
  expect(Math.abs(controlSizes.eye.height - controlSizes.flag.height)).toBeLessThan(1);
  const eyeAt = await page.locator('#menu-hide').boundingBox();
  await page.click('#menu-hide');
  await expect(page.locator('#main-menu .main-menu-content[data-screen="home"]')).toBeHidden();
  await expect(page.locator('#menu-scene-bar')).toBeVisible();
  // (the menu brought back from the very corner the eye was in, the next scene beside it)
  const showAt = await page.locator('#menu-show').boundingBox(), nextAt = await page.locator('#menu-next-scene').boundingBox();
  expect(Math.abs(showAt.x - eyeAt.x)).toBeLessThan(2);
  expect(Math.abs(showAt.y - eyeAt.y)).toBeLessThan(2);
  expect(nextAt.x + nextAt.width).toBeLessThanOrEqual(showAt.x);
  await page.click('#menu-next-scene');
  expect(await page.evaluate(() => menuWorld.scene)).toBe('fishing');
  expect(await page.evaluate(() => chunkStats())).toMatchObject({ pending: 0, holes: 0 });
  await page.click('#menu-show');
  await expect(page.locator('#main-menu .main-menu-content[data-screen="home"]')).toBeVisible();
  await expect(page.locator('#menu-scene-bar')).toBeHidden();
});
