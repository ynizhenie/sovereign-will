import { test, expect } from './helpers.mjs';
import { openGame } from './helpers.mjs';
import { hasReachablePlagueEdge } from '../www/js/domains/world/world.plague-paths.js';

// The Plague (#402), as #404 asked for it
async function startPlague(page) {
  await page.evaluate(() => showMenuScreen('home'));
  await page.evaluate(() => showMenuScreen('modes')); await page.click('#mode-plague');
  await page.click('#plague-play');
  await page.waitForFunction(() => gameStarted && !loading && plagueMode, null, { timeout: 60000 });
  await page.evaluate(() => { isPaused = true; });
}

async function readPreviewMountains(page) {
  return page.locator('[data-screen="generator"] [data-world-preview]').evaluate(canvas => {
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    const colors = [[83, 125, 68], [30, 67, 91], [174, 151, 92], [119, 118, 58], [54, 105, 61], [190, 166, 110], [115, 113, 109], [179, 141, 90]];
    const mountains = [];
    for (let gy = 0; gy < 40; gy++) for (let gx = 0; gx < 40; gx++) {
      const x = Math.floor((gx + 0.5) * canvas.width / 40);
      const y = Math.floor((gy + 0.5) * canvas.height / 40);
      const pixel = (y * canvas.width + x) * 4;
      let mountain = false, bestError = Infinity;
      for (let index = 0; index < colors.length; index++) {
        const color = colors[index];
        const shade = (data[pixel] * color[0] + data[pixel + 1] * color[1] + data[pixel + 2] * color[2]) /
          (color[0] ** 2 + color[1] ** 2 + color[2] ** 2);
        const error = (data[pixel] - color[0] * shade) ** 2 +
          (data[pixel + 1] - color[1] * shade) ** 2 + (data[pixel + 2] - color[2] * shade) ** 2;
        if (error < bestError) { bestError = error; mountain = index >= 6; }
      }
      if (mountain) mountains.push(`${gx},${gy}`);
    }
    return mountains.sort();
  });
}

test('one reachable Plague edge tile is enough to avoid carving extra routes', () => {
  const reachable = new Uint8Array(40 * 40);
  reachable[7] = 1;
  expect(hasReachablePlagueEdge(reachable, 40, 40)).toBe(true);
});

test('Plague never generates ruins or ruin golems', async ({ page }) => {
  const errors = await openGame(page);
  await startPlague(page);
  const result = await page.evaluate(() => ({
    ruins: game.ruinWalls.length,
    ruinCaches: game.loot.filter(item => item.ruinCache).length,
    golems: game.enemies.filter(enemy => enemy.ancientStoneGolem).length
  }));
  expect(result).toEqual({ ruins: 0, ruinCaches: 0, golems: 0 });
  expect(errors).toEqual([]);
});

test('Plague generates no water along the map edge', async ({ page }) => {
  const errors = await openGame(page);
  await startPlague(page);
  const edgeWater = await page.evaluate(() => game.waterTiles.filter(tile => {
    const gx = Math.floor(tile.x / TILE_SIZE), gy = Math.floor(tile.y / TILE_SIZE);
    return gx === 0 || gy === 0 || gx === game.COLS - 1 || gy === game.ROWS - 1;
  }).length);
  expect(edgeWater).toBe(0);
  expect(errors).toEqual([]);
});

test('map previews use the real savanna grass color', async ({ page }) => {
  await openGame(page);
  const previewColors = await page.evaluate(async () => {
    const { renderWorldPreviews, renderSavedMapPreview } = await import('/js/modes/menu/menu.preview.js');
    const canvas = document.querySelector('[data-screen="endless"] [data-world-preview]');
    renderWorldPreviews('savanna-preview', 'classic', {
      desert: 0, mountains: 0, savanna: 1, forest: 0, lakes: 0
    });
    const countSavanna = target => {
      const data = target.getContext('2d').getImageData(0, 0, target.width, target.height).data;
      let count = 0;
      for (let i = 0; i < data.length; i += 4) {
        const shade = data[i] / 119;
        if (Math.abs(data[i + 1] - 118 * shade) <= 3 &&
            Math.abs(data[i + 2] - 58 * shade) <= 3) count++;
      }
      return count;
    };
    const generated = countSavanna(canvas);
    const saved = document.createElement('canvas');
    saved.width = saved.height = 192;
    renderSavedMapPreview(saved, {
      cols: 10,
      rows: 10,
      savanna: Array.from({ length: 10 }, (_, gy) => Array.from({ length: 10 }, (_, gx) => [gx, gy])).flat(),
      name: 'savanna'
    });
    return { generated, saved: countSavanna(saved) };
  });
  expect(previewColors.generated).toBeGreaterThan(100);
  expect(previewColors.saved).toBeGreaterThan(100);
});

test('Plague has its own seeded map preview and generator settings', async ({ page }) => {
  const errors = await openGame(page);
  await expect(page.locator('.menu-gear')).toHaveCount(0);
  await page.evaluate(() => showMenuScreen('editor'));
  await expect(page.locator('.menu-gear')).toHaveCount(0);
  await page.evaluate(() => {
    localStorage.removeItem('sovereign-will-plague-map-generator');
    showMenuScreen('modes');
  });
  await page.click('#mode-plague');
  const preview = page.locator('[data-screen="plague"] [data-world-preview]');
  await expect(preview).toBeVisible();
  await expect(preview).toHaveAttribute('role', 'button');
  const pointers = await page.evaluate(() => ({
    preview: getComputedStyle(document.querySelector('[data-screen="plague"] [data-world-preview]')).cursor
  }));
  expect(pointers).toEqual({ preview: 'pointer' });
  await expect(page.locator('[data-screen="plague"]')).not.toContainText('Карта:');
  await expect(preview).toHaveAttribute('data-preview-kind', 'plague');
  await page.locator('#seed-input').fill('plague-preview-seed');
  await expect(preview).toHaveAttribute('data-seed', 'plague-preview-seed');

  const endlessLakes = await page.evaluate(() => JSON.stringify(GAME_CONFIG.map.lakes));
  await preview.click();
  await expect(page.locator('[data-screen="generator"] h1')).toHaveText('Генератор карт');
  await expect(page.locator('#generator-fields input[data-key="lakes"]')).toHaveCount(0);
  await expect(page.locator('#generator-fields [data-card="plague-water"], #generator-fields [data-card="plague-desert"], #generator-fields [data-card="plague-savanna"]')).toHaveCount(0);
  const lakeShare = page.locator('#generator-fields [data-card="plague-biomes"] input[type="range"]').nth(5);
  await lakeShare.evaluate(input => {
    input.value = '0';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(page.locator('[data-screen="generator"] [data-world-preview]')).toHaveAttribute('data-preview-kind', 'plague');
  await page.click('[data-screen="generator"] [data-back-to]');
  await expect(page.locator('[data-screen="plague"]')).toBeVisible();
  await page.click('#plague-play');
  await page.waitForFunction(() => gameStarted && !loading && plagueMode, null, { timeout: 60000 });

  const result = await page.evaluate(() => ({
    water: game.waterTiles.length,
    plagueLakes: loadData('plague-map-generator', {}).lakes,
    endlessLakes: JSON.stringify(GAME_CONFIG.map.lakes)
  }));
  expect(result).toEqual({
    water: 0,
    plagueLakes: { min: 1, max: 2 },
    endlessLakes
  });
  expect(errors).toEqual([]);
});

test('Plague biomes have a separate percentage distribution that affects generation', async ({ page }) => {
  await openGame(page);
  await page.evaluate(() => showMenuScreen('modes'));
  await page.click('#mode-plague');
  await page.locator('[data-screen="plague"] [data-world-preview]').click();

  const shares = page.locator('#generator-fields [data-card="plague-biomes"] input[type="range"]');
  await expect(shares).toHaveCount(6);
  const biomeOrder = await page.locator('#generator-fields [data-card="plague-biomes"] .generator-field > span:first-child')
    .evaluateAll(labels => labels.map(label => label.textContent));
  expect(biomeOrder).toEqual(['Луга', 'Лес', 'Саванна', 'Пустыня', 'Горы', 'Озёра']);
  expect(await shares.evaluateAll(inputs => inputs.reduce((sum, input) => sum + Number(input.value), 0))).toBe(100);
  const setMeadowShare = value => shares.nth(0).evaluate((input, share) => {
    input.value = String(share);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
  await setMeadowShare(0);
  let adjustedShares = await shares.evaluateAll(inputs => inputs.map(input => Number(input.value)));
  expect(adjustedShares[0]).toBe(0);
  expect(adjustedShares.reduce((sum, share) => sum + share, 0)).toBe(100);
  await setMeadowShare(100);
  adjustedShares = await shares.evaluateAll(inputs => inputs.map(input => Number(input.value)));
  expect(adjustedShares).toEqual([100, 0, 0, 0, 0, 0]);
  const natureGroups = await page.locator('#generator-fields [data-card="plague-nature"] h3')
    .evaluateAll(headings => headings.map(heading => heading.textContent));
  expect(natureGroups).toEqual(['Луга', 'Лес', 'Саванна', 'Пустыня', 'Подножия гор', 'Пляж']);
  await expect(page.locator('#generator-fields [data-card="plague-nature"] input[type="range"]')).toHaveCount(27);
  const meadowTrees = page.locator('#generator-fields [data-card="plague-nature"] [data-biome="grassland"][data-resource="tree"] input[type="range"]');
  await meadowTrees.evaluate(input => {
    input.value = '0';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(await page.evaluate(() => loadData('plague-map-generator', {}).nature.grassland.tree)).toBe(0);
  for (let index = 1; index < 6; index++) {
    const share = shares.nth(index);
    await share.evaluate(input => {
      input.value = '0';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
  }
  const savedShares = await page.evaluate(() => loadData('plague-map-generator', {}).biomes);
  expect(savedShares).toEqual({ mountains: 0, lakes: 0, desert: 0, savanna: 0, forest: 0, grassland: 1 });
  await page.locator('[data-screen="generator"] [data-back-to]').click();
  await page.click('#plague-play');
  await page.waitForFunction(() => gameStarted && !loading && plagueMode, null, { timeout: 60000 });
  const terrain = await page.evaluate(() => ({
    water: game.waterTiles.length,
    desert: game.desertTiles.length,
    savanna: game.savannaTiles.length,
    forests: game.forests.length,
    mountains: game.naturalRocks.filter(rock => rock.plagueMountain).length,
    trees: game.trees.length
  }));
  expect(terrain).toEqual({ water: 0, desert: 0, savanna: 0, forests: 0, mountains: 0, trees: 0 });
});

test('Plague preview fills the map when a biome is set to 100%', async ({ page }) => {
  const errors = await openGame(page);
  await page.evaluate(() => showMenuScreen('modes'));
  await page.click('#mode-plague');
  await page.locator('[data-screen="plague"] [data-world-preview]').click();
  await page.locator('#generator-fields [data-card="plague-biomes"] input[type="range"]').nth(3).evaluate(input => {
    input.value = '100';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  const nonDesertTiles = await page.locator('[data-screen="generator"] [data-world-preview]').evaluate(canvas => {
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let count = 0;
    for (let gy = 0; gy < 40; gy++) for (let gx = 0; gx < 40; gx++) {
      const x = Math.floor((gx + 0.5) * canvas.width / 40);
      const y = Math.floor((gy + 0.5) * canvas.height / 40);
      const pixel = (y * canvas.width + x) * 4;
      const shade = data[pixel + 1] / 151;
      if (Math.abs(data[pixel] - 174 * shade) > 3 || Math.abs(data[pixel + 2] - 92 * shade) > 3) count++;
    }
    return count;
  });
  expect(nonDesertTiles).toBe(0);
  expect(errors).toEqual([]);
});

test('Plague keeps the grassland area close to its selected share', async ({ page }) => {
  const errors = await openGame(page);
  await page.evaluate(() => {
    localStorage.removeItem('sovereign-will-plague-map-generator');
    showMenuScreen('modes');
  });
  await page.click('#mode-plague');
  await page.locator('[data-screen="plague"] [data-world-preview]').click();
  await page.locator('#generator-fields [data-card="plague-biomes"] input[type="range"]').nth(0).evaluate(input => {
    input.value = '0.5';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.locator('[data-screen="generator"] [data-back-to]').click();
  await page.locator('#seed-input').fill('biome-small-grassland');
  await page.click('#plague-play');
  await page.waitForFunction(() => gameStarted && !loading && plagueMode, null, { timeout: 60000 });

  const grassland = await page.evaluate(async () => {
    const { game, TILE_SIZE, getGridPos } = await import('/js/engine/world/index.js');
    const key = (x, y) => {
      const { gx, gy } = getGridPos(x, y);
      return gy * game.COLS + gx;
    };
    const tiles = list => new Set(list.map(tile => key(tile.x, tile.y)));
    const water = tiles(game.waterTiles), beach = tiles(game.beachTiles);
    const desert = tiles(game.desertTiles), savanna = tiles(game.savannaTiles);
    const mountains = tiles(game.naturalRocks.filter(rock => rock.plagueMountain));
    let count = 0;
    for (let gy = 0; gy < game.ROWS; gy++) for (let gx = 0; gx < game.COLS; gx++) {
      const index = gy * game.COLS + gx, x = gx * TILE_SIZE + 15, y = gy * TILE_SIZE + 15;
      const inDesertRegion = game.desertRegion &&
        Math.hypot((x - game.desertRegion.x) / (TILE_SIZE * game.desertRegion.rx),
          (y - game.desertRegion.y) / (TILE_SIZE * game.desertRegion.ry)) <= 1;
      const inForest = game.forests.some(forest =>
        forest.lobes.some(lobe => Math.hypot(lobe.x - x, lobe.y - y) <= lobe.r));
      if (!water.has(index) && !beach.has(index) && !desert.has(index) && !inDesertRegion &&
          !savanna.has(index) && !mountains.has(index) && !inForest) count++;
    }
    return { count, target: Math.floor(game.COLS * game.ROWS * 0.005) };
  });
  expect(grassland.count).toBeLessThanOrEqual(grassland.target + 1);
  expect(errors).toEqual([]);
});

test('Plague can set meadows to zero when another biome is 100%', async ({ page }) => {
  const errors = await openGame(page);
  await page.evaluate(() => showMenuScreen('modes'));
  await page.click('#mode-plague');
  await page.locator('[data-screen="plague"] [data-world-preview]').click();
  await page.locator('#generator-fields [data-card="plague-biomes"] input[type="range"]').nth(3).evaluate(input => {
    input.value = '100';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  const shares = await page.locator('#generator-fields [data-card="plague-biomes"] input[type="range"]')
    .evaluateAll(inputs => inputs.map(input => Number(input.value)));
  expect(shares).toEqual([0, 0, 0, 100, 0, 0]);

  await page.locator('[data-screen="generator"] [data-back-to]').click();
  await page.click('#plague-play');
  await page.waitForFunction(() => gameStarted && !loading && plagueMode, null, { timeout: 60000 });
  const terrain = await page.evaluate(() => ({
    deserts: game.desertTiles.length,
    tiles: game.COLS * game.ROWS,
    desertAtHall: game.desertTiles.some(tile =>
      tile.x === Math.floor(townHall.x / TILE_SIZE) * TILE_SIZE + TILE_SIZE / 2 &&
      tile.y === Math.floor(townHall.y / TILE_SIZE) * TILE_SIZE + TILE_SIZE / 2),
    shares: loadData('plague-map-generator', {}).biomes
  }));
  expect(terrain.shares.grassland).toBe(0);
  expect(terrain.shares.desert).toBe(1);
  expect(terrain.desertAtHall).toBe(true);
  expect(terrain.deserts).toBeGreaterThan(terrain.tiles - 32);
  expect(errors).toEqual([]);
});

test('Plague preview and generation use the same mountain clusters with mixed biomes', async ({ page }) => {
  const errors = await openGame(page);
  await page.evaluate(() => {
    localStorage.removeItem('sovereign-will-plague-map-generator');
    showMenuScreen('modes');
  });
  await page.click('#mode-plague');
  await page.locator('#seed-input').fill('plague-a');
  await page.locator('[data-screen="plague"] [data-world-preview]').click();
  const previewMountains = await readPreviewMountains(page);
  await page.locator('[data-screen="generator"] [data-back-to]').click();
  await page.click('#plague-play');
  await page.waitForFunction(() => gameStarted && !loading && plagueMode, null, { timeout: 60000 });
  const actualMountains = await page.evaluate(async () => {
    const { game, TILE_SIZE } = await import('/js/engine/world/index.js');
    const deserts = new Set(game.desertTiles.map(tile =>
      `${Math.floor(tile.x / TILE_SIZE)},${Math.floor(tile.y / TILE_SIZE)}`));
    const mountains = game.naturalRocks.filter(rock => rock.plagueMountain)
      .map(rock => `${Math.floor(rock.x / TILE_SIZE)},${Math.floor(rock.y / TILE_SIZE)}`).sort();
    return { mountains, desertMountains: mountains.filter(tile => deserts.has(tile)).length };
  });
  expect(actualMountains.mountains).toEqual(previewMountains);
  expect(actualMountains.desertMountains).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('Plague opens broad AI routes from the map edge through fully mountainous terrain', async ({ page }) => {
  const errors = await openGame(page);
  await page.evaluate(() => showMenuScreen('modes'));
  await page.click('#mode-plague');
  await page.locator('#seed-input').fill('plague-mountain-path-test');
  await page.locator('[data-screen="plague"] [data-world-preview]').click();
  await page.locator('#generator-fields [data-card="plague-biomes"] input[type="range"]').nth(4).evaluate(input => {
    input.value = '100';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  const previewMountains = await readPreviewMountains(page);
  await page.locator('[data-screen="generator"] [data-back-to]').click();
  await page.click('#plague-play');
  await page.waitForFunction(() => gameStarted && !loading && plagueMode, null, { timeout: 60000 });
  const result = await page.evaluate(async () => {
    const { game } = await import('/js/engine/world/index.js');
    const { getEnemyReach, isTileBlockedForEnemyStrict } = await import('/js/engine/movement/index.js');
    const reachable = getEnemyReach();
    let edgeReach = 0;
    for (let gx = 0; gx < game.COLS; gx++) {
      for (const gy of [0, game.ROWS - 1]) {
        if (reachable[gy * game.COLS + gx] && !isTileBlockedForEnemyStrict(gx, gy)) edgeReach++;
      }
    }
    for (let gy = 1; gy < game.ROWS - 1; gy++) {
      for (const gx of [0, game.COLS - 1]) {
        if (reachable[gy * game.COLS + gx] && !isTileBlockedForEnemyStrict(gx, gy)) edgeReach++;
      }
    }
    const perimeter = [];
    for (let gx = 0; gx < game.COLS; gx++) perimeter.push([gx, 0]);
    for (let gy = 1; gy < game.ROWS; gy++) perimeter.push([game.COLS - 1, gy]);
    for (let gx = game.COLS - 2; gx >= 0; gx--) perimeter.push([gx, game.ROWS - 1]);
    for (let gy = game.ROWS - 2; gy > 0; gy--) perimeter.push([0, gy]);
    const openEdge = perimeter.map(([gx, gy]) =>
      reachable[gy * game.COLS + gx] && !isTileBlockedForEnemyStrict(gx, gy));
    const edgeSections = openEdge.reduce((count, open, index) =>
      count + (open && !openEdge[(index + openEdge.length - 1) % openEdge.length] ? 1 : 0), 0);
    const mountains = game.naturalRocks.filter(rock => rock.plagueMountain)
      .map(rock => `${Math.floor(rock.x / TILE_SIZE)},${Math.floor(rock.y / TILE_SIZE)}`).sort();
    return { edgeReach, edgeSections, mountains };
  });
  expect(result.mountains).toEqual(previewMountains.sort());
  expect(result.edgeReach).toBeGreaterThanOrEqual(6);
  expect(result.edgeSections).toBeGreaterThanOrEqual(2);
  expect(result.edgeSections).toBeLessThanOrEqual(4);
  expect(errors).toEqual([]);
});

test('Plague does not place ore sources or maintain boars in the starting zone', async ({ page }) => {
  const errors = await openGame(page);
  await startPlague(page);
  const result = await page.evaluate(() => {
    const hall = getGridPos(townHall.x, townHall.y);
    const half = GAME_CONFIG.territory.startTiles / 2;
    const inStart = resource => {
      const { gx, gy } = getGridPos(resource.x, resource.y);
      return gx >= Math.ceil(hall.gx - half) && gx < hall.gx + half &&
        gy >= Math.ceil(hall.gy - half) && gy < hall.gy + half;
    };
    return {
      iron: game.ironOres.length,
      coal: game.coalOres.length,
      spawners: game.naturalRocks.filter(rock => rock.oreSpawner).length,
      mountains: game.naturalRocks.filter(rock => rock.plagueMountain).length,
      boarsInStart: game.boars.filter(boar => !boar.isCarcass && inStart(boar)).length
    };
  });
  expect(result.iron).toBe(0);
  expect(result.coal).toBe(0);
  expect(result.spawners).toBe(0);
  expect(result.mountains).toBeGreaterThan(0);
  expect(result.boarsInStart).toBe(0);
  expect(errors).toEqual([]);
});

test('Plague map presets can be saved and applied independently', async ({ page }) => {
  await openGame(page);
  await page.evaluate(() => {
    localStorage.removeItem('sovereign-will-plague-map-generator');
    localStorage.removeItem('sovereign-will-plague-map-presets');
    localStorage.removeItem('sovereign-will-map-presets');
    localStorage.setItem('sovereign-will-plague-map-generator', JSON.stringify({
      biomes: { lakes: 0.03, desert: 0.15, savanna: 0.2, forest: 0.05, grassland: 0.57 },
      desertRadiusX: { min: 5, max: 12 },
      desertRadiusY: { min: 5, max: 12 },
      savannaRadiusX: { min: 4, max: 14 },
      savannaRadiusY: { min: 4, max: 14 },
      savannaAroundDesert: true
    }));
    showMenuScreen('modes');
  });
  await page.click('#mode-plague');
  await page.locator('[data-screen="plague"] [data-world-preview]').click();
  await expect(page.locator('.preset-bar')).toBeVisible();
  await expect(page.locator('#generator-fields [data-card="plague-water"], #generator-fields [data-card="plague-desert"], #generator-fields [data-card="plague-savanna"]')).toHaveCount(0);
  const desertShare = page.locator('#generator-fields [data-card="plague-biomes"] input[type="range"]').nth(3);
  await desertShare.evaluate(input => {
    input.value = '30';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.click('#preset-save');
  await page.click('#preset-save');
  await expect(page.locator('#preset-list [data-preset="Пресет 1"]')).toHaveCount(1);

  await desertShare.evaluate(input => {
    input.value = '0';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.click('#preset-pick');
  await page.click('#preset-list [data-preset="Пресет 1"]');
  const persisted = await page.evaluate(() => ({
    plague: loadData('plague-map-generator', {}),
    plaguePresets: loadData('plague-map-presets', {}),
    endlessPresets: loadData('map-presets', {})
  }));
  expect(persisted.plague.biomes.desert).toBeCloseTo(0.3);
  expect(persisted.plaguePresets['Пресет 1'].biomes.desert).toBeCloseTo(0.3);
  expect(persisted.endlessPresets).toEqual({});

  await page.click('#preset-pick');
  await page.click('#preset-standard');
  const defaults = await page.evaluate(() => loadData('plague-map-generator', {}).biomes);
  expect(defaults).toEqual({ mountains: 0.07, desert: 0.15, savanna: 0.2, forest: 0.05, lakes: 0.01, grassland: 0.52 });
});

test('Plague camera is not interpolated twice between frames', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  const r = await page.evaluate(() => {
    game.plagueMode = true;
    game.gameMode = 'endless';
    camera.prevX = 100;
    camera.prevY = 80;
    camera.x = 140;
    camera.y = 120;
    let seen = null;
    drawBetweenSteps(0.5, () => { seen = { x: camera.x, y: camera.y }; });
    return { seen, camera: { x: camera.x, y: camera.y } };
  });
  expect(r.seen).toEqual(r.camera);
  expect(r.seen).toEqual({ x: 140, y: 120 });
  expect(errors).toEqual([]);
});

test('Plague defeat camera flies to the fallen player, not the town hall', async ({ page }) => {
  const errors = await openGame(page);
  await startPlague(page);
  const result = await page.evaluate(() => {
    const hero = game.settlers.find(unit => unit.plagueHero);
    hero.x = townHall.x + 150;
    hero.y = townHall.y + 90;
    hero.hp = 0;
    const player = { x: hero.x, y: hero.y };
    removeDeadSettlers();
    updateDefeat(DEFEAT_FLY_SECONDS);
    return {
      corpseMarked: game.corpses.some(corpse => corpse.plagueHero),
      camera: { x: camera.x, y: camera.y },
      player,
      hall: { x: townHall.x, y: townHall.y }
    };
  });
  expect(result.corpseMarked).toBe(true);
  expect(result.camera).toEqual(result.player);
  expect(Math.hypot(result.camera.x - result.hall.x, result.camera.y - result.hall.y)).toBeGreaterThan(1);
  expect(errors).toEqual([]);
});

test('Plague defaults use a six-tile squad search, improved recovery and healing, with Play under the settings', async ({ page }) => {
  const errors = await openGame(page);
  await page.evaluate(() => showMenuScreen('home'));
  await page.evaluate(() => showMenuScreen('modes')); await page.click('#mode-plague');
  const menuOrder = await page.locator('[data-screen="plague"]').evaluate(screen => {
    const children = [...screen.children];
    const seedRow = screen.querySelector('[data-seed-slot="plague"]').closest('.world-preview-row');
    return children.indexOf(screen.querySelector('#plague-play')) < children.indexOf(screen.querySelector('.plague-spawn-settings')) &&
      children.indexOf(screen.querySelector('#plague-play')) < children.indexOf(seedRow);
  });
  expect(menuOrder).toBe(true);
  await page.click('#plague-play');
  await page.waitForFunction(() => gameStarted && !loading && plagueMode, null, { timeout: 60000 });
  const stats = await page.evaluate(() => {
    const hero = settlers.find(unit => unit.plagueHero);
    return {
      commandRange: plague.commandRange / TILE_SIZE,
      energyRegen: plague.energyRegen,
      healStrength: plague.healStrength,
      heroSpeed: hero.speed,
      zombieSpeed: GAME_CONFIG.settlerTypes.zombie.speed
    };
  });
  expect(stats).toEqual({ commandRange: 6, energyRegen: 0.25, healStrength: 2.5, heroSpeed: 0.85, zombieSpeed: 0.85 });
  expect(errors).toEqual([]);
});

test('Plague groups level their enemies by group number', async ({ page }) => {
  await openGame(page);
  await startPlague(page);
  const groups = await page.evaluate(() => {
    const p = game.plague;
    return [10, 20, 30].map(groupNumber => {
      game.enemies = [];
      p.groups = [];
      p.groupCount = 1;
      p.groupDelay = 0;
      p.pendingGroupSpawns = [];
      p.initialGroupSpawnTimer = 0;
      p.groupId = groupNumber - 1;
      tickPlague(0);
      const spawned = game.enemies.filter(enemy => enemy.plagueGroupId === groupNumber);
      return { groupNumber, levels: [...new Set(spawned.map(enemy => enemy.level))] };
    });
  });
  expect(groups).toEqual([
    { groupNumber: 10, levels: [1] },
    { groupNumber: 20, levels: [2] },
    { groupNumber: 30, levels: [3] }
  ]);
});

test('Plague groups can use crossbow presets', async ({ page }) => {
  await openGame(page);
  await startPlague(page);
  const weapons = await page.evaluate(() => {
    const presets = GAME_CONFIG.wavePresets;
    const savedItems = Object.fromEntries(Object.entries(presets.items).map(([id, rule]) => [id, { ...rule }]));
    const savedBig = { ...presets.big }, savedPet = { ...presets.pet };
    try {
      Object.values(presets.items).forEach(rule => Object.assign(rule, { fromWave: 1, startWeight: 0, endWeight: 0 }));
      Object.assign(presets.items.crossbow, { fromWave: 1, startWeight: 1, endWeight: 1 });
      presets.big.fromWave = Infinity;
      presets.pet.fromWave = Infinity;
      game.plague.groups = [];
      game.plague.groupCount = 1;
      game.plague.groupDelay = 0;
      game.plague.pendingGroupSpawns = [];
      game.plague.initialGroupSpawnTimer = 0;
      game.plague.groupId = 0;
      game.enemies = [];
      tickPlague(0);
      return game.enemies.map(enemy => enemy.weapon);
    } finally {
      for (const [id, rule] of Object.entries(savedItems)) Object.assign(presets.items[id], rule);
      Object.assign(presets.big, savedBig);
      Object.assign(presets.pet, savedPet);
    }
  });
  expect(weapons.length).toBeGreaterThan(0);
  expect([...new Set(weapons)]).toEqual(['crossbow']);
});

test('Plague keeps deserts and savannas independent and caps each biome at half the map', async ({ page }) => {
  const errors = await openGame(page);
  await startPlague(page);
  const generatedStructures = await page.evaluate(() => ({
    ruinWalls: game.ruinWalls.length,
    ruinCaches: game.loot.filter(item => item.ruinCache).length,
    enemyCampStructures: game.enemyTents.filter(tent => tent.campStructure).length,
    enemyCamps: game.enemyCamps.length
  }));
  expect(generatedStructures).toEqual({ ruinWalls: 0, ruinCaches: 0, enemyCampStructures: 0, enemyCamps: 0 });
  const terrain = await page.evaluate(() => ({
    total: game.COLS * game.ROWS,
    savanna: game.savannaTiles.length,
    desert: game.desertTiles.length,
    cacti: game.cacti.length,
    pebbles: game.pebbles.length,
    desertPebbles: game.pebbles.filter(pebble => isDesertTile(pebble.x, pebble.y)).length,
    palms: game.trees.filter(tree => tree.palm).length,
    naturalRocks: game.naturalRocks.filter(rock => !rock.oreSpawner).length,
    separateSavanna: game.savannaTiles.some(tile =>
      ![-1, 0, 1].some(dy => [-1, 0, 1].some(dx =>
        (dx || dy) && thingAt(game.desertTiles, tile.x + dx * TILE_SIZE, tile.y + dy * TILE_SIZE))))
  }));
  expect(terrain.savanna).toBeLessThanOrEqual(terrain.total / 2);
  expect(terrain.desert).toBeLessThanOrEqual(terrain.total / 2);
  expect(terrain.savanna + terrain.desert).toBeLessThanOrEqual(terrain.total);
  expect(terrain.cacti).toBeLessThanOrEqual(8);
  expect(terrain.desertPebbles).toBeLessThanOrEqual(7);
  expect(terrain.palms).toBeLessThanOrEqual(3);
  expect(terrain.naturalRocks).toBeGreaterThan(0);
  if (terrain.desert > 0) {
    expect(terrain.savanna).toBeGreaterThan(0);
    expect(terrain.separateSavanna).toBe(true);
  }
  expect(errors).toEqual([]);
});

test('Plague can generate no biomes or savanna alone, but never desert alone', async ({ page }) => {
  const errors = await openGame(page);
  await startPlague(page);
  const biomes = await page.evaluate(async () => {
    const { generateMap } = await import('/js/domains/world/world.generator.js');
    const { createWorldSeed } = await import('/js/engine/world/rng.js');
    const originalMap = { ...GAME_CONFIG.map }, originalSeed = game.worldSeed;
    const results = [];
    const boundaryMisses = () => game.desertTiles.reduce((total, desert) => {
      let missing = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const x = desert.x + dx * TILE_SIZE, y = desert.y + dy * TILE_SIZE;
        if (x < 15 || y < 15 || x >= game.WORLD_WIDTH - 15 || y >= game.WORLD_HEIGHT - 15 ||
            thingAt(game.waterTiles, x, y) || thingAt(game.desertTiles, x, y)) continue;
        if (!thingAt(game.savannaTiles, x, y)) missing++;
      }
      return total + missing;
    }, 0);
    const generate = (deserts, savannas, seed) => {
      GAME_CONFIG.map.deserts = { min: deserts, max: deserts };
      GAME_CONFIG.map.savannas = { min: savannas, max: savannas };
      GAME_CONFIG.map.desertRadiusX = { min: 8, max: 8 };
      GAME_CONFIG.map.desertRadiusY = { min: 8, max: 8 };
      GAME_CONFIG.map.savannaRadiusX = { min: 8, max: 8 };
      GAME_CONFIG.map.savannaRadiusY = { min: 8, max: 8 };
      GAME_CONFIG.map.desertMaxShare = GAME_CONFIG.map.savannaMaxShare = 0.5;
      game.worldSeed = createWorldSeed(seed);
      generateMap();
      results.push({
        deserts: game.desertTiles.length,
        savannas: game.savannaTiles.length,
        unbufferedEdges: boundaryMisses()
      });
    };
    try {
      generate(0, 0, 'plague-empty-biomes');
      generate(0, 1, 'plague-savanna-only');
      generate(1, 0, 'plague-desert-with-savanna-ring');
      return results;
    } finally {
      for (const key of Object.keys(GAME_CONFIG.map)) if (!(key in originalMap)) delete GAME_CONFIG.map[key];
      Object.assign(GAME_CONFIG.map, originalMap);
      game.worldSeed = originalSeed;
    }
  });
  expect(biomes[0]).toMatchObject({ deserts: 0, savannas: 0 });
  expect(biomes[1].deserts).toBe(0);
  expect(biomes[1].savannas).toBeGreaterThan(0);
  expect(biomes[2].deserts).toBeGreaterThan(0);
  expect(biomes[2].savannas).toBeGreaterThan(0);
  expect(biomes[2].unbufferedEdges).toBe(0);
  expect(errors).toEqual([]);
});

test('Plague terrain may cover the hero starting tiles', async ({ page }) => {
  await openGame(page);
  await startPlague(page);
  const overlaps = await page.evaluate(async () => {
    const { generateMap } = await import('/js/domains/world/world.generator.js');
    const { createWorldSeed } = await import('/js/engine/world/rng.js');
    const originalMap = { ...GAME_CONFIG.map }, originalSeed = game.worldSeed;
    const results = [];
    const underHero = tile => Math.abs(tile.x - townHall.x) <= TILE_SIZE / 2 &&
      Math.abs(tile.y - townHall.y) <= TILE_SIZE / 2;
    // (each on its own: big deserts, then a savanna patch and no lakes, as a lake or a desert left a patch no room on this small map)
    const kinds = [
      ['desert', { deserts: { min: 2, max: 2 }, desertRadiusX: { min: 12, max: 12 }, desertRadiusY: { min: 12, max: 12 }, desertMaxShare: 0.5, savannas: { min: 0, max: 0 } }],
      ['savanna', { deserts: { min: 0, max: 0 }, savannas: { min: 1, max: 1 }, savannaRadiusX: { min: 8, max: 8 }, savannaRadiusY: { min: 8, max: 8 }, savannaMaxShare: 0.5, lakes: { min: 0, max: 0 } }]
    ];
    try {
      for (const [kind, settings] of kinds) {
        for (const key of Object.keys(GAME_CONFIG.map)) if (!(key in originalMap)) delete GAME_CONFIG.map[key];
        Object.assign(GAME_CONFIG.map, originalMap, settings);
        for (let i = 0; i < 24; i++) {
          game.worldSeed = createWorldSeed(`plague-start-biome-${i}`);
          generateMap();
          results.push({ [kind]: (kind === 'desert' ? game.desertTiles : game.savannaTiles).some(underHero) });
        }
      }
      return results;
    } finally {
      for (const key of Object.keys(GAME_CONFIG.map)) if (!(key in originalMap)) delete GAME_CONFIG.map[key];
      Object.assign(GAME_CONFIG.map, originalMap);
      game.worldSeed = originalSeed;
    }
  });
  expect(overlaps.some(result => result.desert)).toBe(true);
  expect(overlaps.some(result => result.savanna)).toBe(true);
});

test('Plague does not accumulate resources for packs at the hidden town hall', async ({ page }) => {
  const errors = await openGame(page);
  await startPlague(page);
  const result = await page.evaluate(async () => {
    const { makeBonesAndRot } = await import('/js/domains/factions/undead/index.js');
    const { keepStoresInStep } = await import('/js/domains/colony/storage/index.js');
    const bones = stock.bones, rot = stock.rot;
    game.piles = [];
    townHall.store = {};
    makeBonesAndRot(1200);
    keepStoresInStep();
    return {
      bonesUnchanged: stock.bones === bones,
      rotUnchanged: stock.rot === rot,
      piles: game.piles.length,
      hallStock: Object.values(townHall.store).reduce((total, amount) => total + amount, 0)
    };
  });
  expect(result).toEqual({ bonesUnchanged: true, rotUnchanged: true, piles: 0, hallStock: 0 });
  expect(errors).toEqual([]);
});

test('early Plague bands come in on standable ground away from the hero and use Endless wave presets (#404, 2, 3, 8)', async ({ page }) => {
  const errors = await openGame(page);
  await startPlague(page); // (#418: no check for savanna here: a Plague map may have none, as the test of its biomes says)
  const r = await page.evaluate(() => {
    const hero = settlers.find(s => s.plagueHero);
    const seen = [];
    for (let i = 0; i < 40; i++) {
      enemies.length = 0;
      plague.groups = [];
      plague.groupCount = 1;
      plague.groupDelay = 0;
      plague.pendingGroupSpawns = [];
      plague.initialGroupSpawnTimer = 0;
      tickPlague(1 / 60);
      seen.push(enemies.map(en => ({ x: en.x, y: en.y, key: en.enemyKey, weapon: getEnemyDef(en).weapon })));
    }
    const all = seen.flat();
    const standable = en => { const g = getGridPos(en.x, en.y); return !isTileBlockedForEnemyStrict(g.gx, g.gy); };
    return {
      bands: seen.filter(band => band.length).length,
      sizes: [Math.min(...seen.map(b => b.length)), Math.max(...seen.map(b => b.length))],
      standable: all.every(standable),
      far: all.every(en => Math.hypot(en.x - hero.x, en.y - hero.y) >= 10 * TILE_SIZE),
      crossbows: all.filter(en => en.weapon === 'crossbow').length,
      humans: all.every(en => enemyFactionOf(en.key).id === 'humans')
    };
  });
  expect(r.bands).toBeGreaterThan(30);
  expect(r.sizes[0]).toBeGreaterThanOrEqual(3);
  expect(r.sizes[1]).toBeLessThanOrEqual(5); // (level 1: 3 to 5)
  expect(r).toMatchObject({ standable: true, far: true, crossbows: 0, humans: true });
  expect(errors).toEqual([]);
});

test('Plague healers carry one medbag, fight unarmed, and leave unarmed corpses', async ({ page }) => {
  const errors = await openGame(page);
  await startPlague(page);
  const result = await page.evaluate(async () => {
    const { createConfiguredEnemy, getEnemyDef, removeDeadEnemies, tickEnemies } =
      await import('/js/domains/conflict/waves/index.js');
    const hero = settlers.find(s => s.plagueHero);
    const medic = createConfiguredEnemy({ x: hero.x + 40, y: hero.y }, 'raider_medic');
    const levelTwoHealingExperience = getUnitExperienceForLevel(2, 'healing');
    setUnitExperience(medic, levelTwoHealingExperience, 'healing');
    game.enemies.length = 0;
    game.enemies.push(medic);
    tickEnemies(1 / 60);
    const attackWeapon = medic.weapon;

    medic.weapon = 'club';
    medic.armor = 'iron';
    medic.shield = true;
    medic.helmet = 'helmet';
    medic.helmetGear = 'helmet';
    medic.hp = 0;
    game.loot.length = 0;
    removeDeadEnemies();
    const corpse = game.corpses[game.corpses.length - 1];
    game.corpses.length = 0;
    game.corpses.push(corpse);
    corpse.x = hero.x + 10;
    corpse.y = hero.y;

    game.plague.reviveTimer = 0;
    game.plague.energy = 100;
    document.getElementById('plague-revive').click();
    const raised = settlers.find(s => s.plagueUnit && !s.plagueHero);
    return {
      attackWeapon,
      tool: getEnemyDef(medic).tool,
      levelTwoHealingExperience,
      corpse: {
        weapon: corpse.weapon,
        tool: corpse.tool,
        armor: corpse.armor,
        shield: corpse.shield,
        helmet: corpse.helmet,
        helmetGear: corpse.helmetGear || null,
        level: corpse.level,
        progression: corpse.progression,
        loot: game.loot.length
      },
      raised: raised && {
        weapon: raised.weapon, tool: raised.tool, armor: raised.armor, shield: raised.shield, helmet: raised.helmet,
        level: raised.level, healingLevel: getUnitLevel(raised, 'healing'), healingExperience: raised.progression.healing
      }
    };
  });
  expect(result).toMatchObject({
    attackWeapon: 'fist',
    tool: 'medbag',
    corpse: {
      weapon: 'fist', tool: 'none', armor: null, shield: false, helmet: false, helmetGear: null,
      level: 2, loot: 0
    },
    raised: { weapon: 'fist', tool: 'none', armor: null, shield: false, helmet: false, level: 2, healingLevel: 2 }
  });
  expect(result.corpse.progression).toMatchObject({ healing: result.levelTwoHealingExperience });
  expect(result.raised.healingExperience).toBe(result.levelTwoHealingExperience);
  expect(errors).toEqual([]);
});

test('Plague fills the configured group count and replaces cleared groups without a replacement delay', async ({ page }) => {
  const errors = await openGame(page);
  await page.evaluate(() => showMenuScreen('home'));
  await page.evaluate(() => showMenuScreen('modes')); await page.click('#mode-plague');
  await expect(page.locator('[data-plague-range]')).toHaveCount(0);
  const groupCount = page.locator('#plague-group-count');
  await expect(groupCount).toHaveValue('3');
  await page.locator('[data-plague-choice="groupCount"][data-plague-value="custom"]').click();
  await groupCount.fill('4');
  await groupCount.dispatchEvent('change');
  expect(await page.evaluate(() => plagueSettings.groupCount)).toBe(4);
  await page.locator('[data-plague-choice="groupDelay"][data-plague-value="custom"]').click();
  const groupDelay = page.locator('#plague-group-delay');
  await groupDelay.fill('150');
  await groupDelay.dispatchEvent('change');
  expect(await page.evaluate(() => plagueSettings.groupDelay)).toBe(120);
  await expect(groupDelay).toHaveAttribute('max', '120');
  await groupDelay.fill('0');
  await groupDelay.dispatchEvent('change');
  await page.reload();
  await page.evaluate(() => { showMenuScreen('home'); showMenuScreen('modes'); });
  await page.click('#mode-plague');
  await expect(page.locator('#plague-group-count')).toHaveValue('4');
  await expect(page.locator('#plague-group-count')).toBeVisible();
  await expect(page.locator('#plague-group-delay')).toHaveValue('0');
  await expect(page.locator('#plague-group-delay')).toBeVisible();
  await page.click('#plague-play');
  await page.waitForFunction(() => gameStarted && !loading && plagueMode, null, { timeout: 60000 });
  await page.evaluate(() => { isPaused = true; });
  const counts = await page.evaluate(() => {
    plague.initialGroupSpawnTimer = 0;
    plague.pendingGroupSpawns = [];
    tickPlague(0);
    const initial = plague.groups.length;
    plague.groups[0].killed = plague.groups[0].size;
    tickPlague(0);
    return { target: plague.groupCount, initial, afterClearingOne: plague.groups.length };
  });
  expect(counts).toEqual({ target: 4, initial: 4, afterClearingOne: 4 });
  expect(errors).toEqual([]);
});

test('Plague band size grows with level and caps at 30', async ({ page }) => {
  const errors = await openGame(page);
  await startPlague(page);
  const result = await page.evaluate(async () => {
    const { plagueGroupMaxSize } = await import('/js/modes/plague/plague.rules.js');
    plague.upgrades = { growth: 100 };
    const sizes = [];
    for (let i = 0; i < 120; i++) {
      enemies.length = 0;
      plague.groups.length = 0;
      plague.groupCount = 1;
      plague.groupDelay = 0;
      plague.pendingGroupSpawns = [];
      plague.initialGroupSpawnTimer = 0;
      tickPlague(1 / 60);
      if (plague.groups.length) sizes.push(plague.groups[0].size);
    }
    return {
      sizes,
      milestones: [5, 10, 15, 20, 25, 30, 35, 40].map(plagueGroupMaxSize)
    };
  });
  expect(result.milestones).toEqual([5, 8, 12, 15, 19, 23, 26, 30]);
  expect(result.sizes).toContain(30);
  expect(Math.min(...result.sizes)).toBeGreaterThanOrEqual(3);
  expect(Math.max(...result.sizes)).toBe(30);
  expect(errors).toEqual([]);
});

test('Plague adds one enemy group each configured number of levels, up to ten', async ({ page }) => {
  await openGame(page);
  const counts = await page.evaluate(async () => {
    const { plagueTargetGroupCount } = await import('/js/modes/plague/plague.rules.js');
    return [1, 6, 7, 14, 49, 100].map(level => plagueTargetGroupCount(level, 3, 7));
  });
  expect(counts).toEqual([3, 3, 4, 5, 10, 10]);
});

test('Plague enemy armor progresses by band level without player gear unlocks', async ({ page }) => {
  const errors = await openGame(page);
  await startPlague(page);
  const result = await page.evaluate(() => {
    const armor = [];
    for (let i = 0; i < 128; i++) {
      const enemy = createConfiguredEnemy({ x: townHall.x, y: townHall.y }, 'raider');
      dressForWave(enemy, GAME_CONFIG.enemies.raider, 20);
      if (enemy.armor) armor.push(enemy.armor);
    }
    return {
      hasGearUnlocks: ['gear:leather_armor', 'gear:armor'].some(key => game.armory[key] > 0 || game.unlocked[key]),
      earlyChance: getWaveGearChance('leather', 1),
      lateChance: getWaveGearChance('leather', 20),
      armoredEnemies: armor.length
    };
  });
  expect(result.hasGearUnlocks).toBe(false);
  expect(result.earlyChance).toBe(0);
  expect(result.lateChance).toBeGreaterThan(0);
  expect(result.armoredEnemies).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('Plague: upgrade cards affect the hero and squad, while the menu shows only current stats (#404, 4, 5)', async ({ page }) => {
  const errors = await openGame(page);
  await startPlague(page);
  const r = await page.evaluate(() => {
    const hero = settlers.find(s => s.plagueHero);
    const zombie = createSettler('zombie', 990, hero.x + 40, hero.y, { plagueUnit: true, masterId: hero.id });
    zombie.speed = GAME_CONFIG.settlerTypes.zombie.speed;
    settlers.push(zombie);
    plague.offer = ['speed', 'energy_capacity', 'squad_size'];
    applyPlagueCardOffer();
    const cards = [...document.querySelectorAll('#plague-card-offer .plague-upgrade-card')];
    const rows = cards.map(card => Math.round(card.getBoundingClientRect().top));
    cards[0].click();
    document.getElementById('plague-upgrades-toggle').click();
    const statRows = [...document.querySelectorAll('#plague-character-stats .plague-character-stat')];
    const stats = statRows.map(row => row.querySelector('b').textContent);
    const highlightedStats = statRows.filter(row => row.querySelector('b').classList.contains('raised'))
      .map(row => row.querySelector('span').textContent);
    const healthLabels = [...document.querySelectorAll('.plague-character-group')][0]
      .querySelectorAll('.plague-character-stat span');
    const groupCount = document.querySelectorAll('.plague-character-group-title').length;
    const statLabels = statRows.map(row => row.querySelector('span').textContent);
    const hasDisclosure = !!document.querySelector('#plague-character-stats details');
    const hasUpgradeList = !!document.querySelector('#plague-upgrades-list');
    document.getElementById('plague-upgrades-close').click();
    return {
      oneRow: new Set(rows).size === 1, speedFactor: plague.speedFactor, squadSpeed: +(zombie.speed / GAME_CONFIG.settlerTypes.zombie.speed).toFixed(2),
      currentOnly: stats.length === 14 && stats.every(text => !text.includes('→')),
      healthRowsTogether: [...healthLabels].map(label => label.textContent).join(' / ') === 'Здоровье / Здоровье зомби / большого зомби',
      highlightedStats,
      groupCount,
      showsRaiseCost: statLabels.some(label => label.includes('Энергия за воскрешение')), hasDisclosure,
      level: document.getElementById('plague-level').textContent, hasUpgradeList,
      standing: (() => { isPaused = false; update(1 / 60); isPaused = true; return { swaying: !!hero.swaying, idle: !!hero.isIdle }; })()
    };
  });
  expect(r.highlightedStats).toEqual(['Скорость']);
  expect(r).toMatchObject({
    oneRow: true, speedFactor: 1.1, squadSpeed: 1.1, currentOnly: true,
    healthRowsTogether: true, groupCount: 6, showsRaiseCost: false, hasDisclosure: false, hasUpgradeList: false
  });
  expect(r.standing).toEqual({ swaying: false, idle: false }); // (no sway, no "zZ" over it)
  expect(r.level).toContain('2');
  expect(errors).toEqual([]);
});

test('Plague grave work multiplies energy regeneration, but only while the Necromancer works there', async ({ page }) => {
  const errors = await openGame(page);
  await startPlague(page);
  const result = await page.evaluate(async () => {
    const { tickSettlers } = await import('/js/domains/colony/settlers/index.js');
    const { tickPlague } = await import('/js/modes/plague/plague.rules.js');
    const hero = settlers.find(unit => unit.plagueHero);
    game.settlers = [hero];
    const grave = { type: 'grave', x: hero.x, y: hero.y, rest: 0 };
    game.buildings = [grave];
    game.corpses = [];
    plague.energy = 0;
    tickSettlers(1);
    const waitsForOrder = plague.energy === 0 && !hero.plagueGraveWorkActive;
    tickPlague(1);
    const normalGain = plague.energy;
    plague.energy = 0;
    mouse.x = grave.x; mouse.y = grave.y; handleCanvasClick();
    tickSettlers(1 / 60);
    const working = hero.activity === 'necromancy' && hero.plagueGraveWorkActive;
    tickPlague(1);
    const graveGain = plague.energy;
    plague.offer = ['grave_energy'];
    applyPlagueCardOffer();
    document.querySelector('#plague-card-offer .plague-upgrade-card').click();
    const upgradedMultiplier = plague.graveEnergyMultiplier;
    plague.energy = 0;
    tickPlague(1);
    const upgradedGain = plague.energy;
    mouse.x = hero.x + 100; mouse.y = hero.y + 100; handleCanvasClick();
    plague.energy = 0;
    tickPlague(1);
    const afterCancelGain = plague.energy;

    hero.x = grave.x; hero.y = grave.y;
    plague.energy = plague.maxEnergy - 0.1;
    mouse.x = grave.x; mouse.y = grave.y; handleCanvasClick();
    tickSettlers(1 / 60);
    tickPlague(1);
    const cappedEnergy = plague.energy;
    tickSettlers(1 / 60);
    document.getElementById('plague-upgrades-toggle').click();
    const graveStat = [...document.querySelectorAll('.plague-character-stat')]
      .find(row => row.querySelector('span').textContent === 'Из могилы');
    const graveStatValue = graveStat?.querySelector('b').textContent;
    document.getElementById('plague-upgrades-close').click();
    return {
      waitsForOrder, normalGain, working, graveGain, upgradedMultiplier, upgradedGain, afterCancelGain, cappedEnergy,
      maxEnergy: plague.maxEnergy, stoppedAtCapacity: hero.plagueGraveTarget === null, graveStatValue
    };
  });
  expect(result.waitsForOrder).toBe(true);
  expect(result.normalGain).toBe(0.25);
  expect(result.working).toBe(true);
  expect(result.graveGain).toBeCloseTo(0.275, 4);
  expect(result.upgradedMultiplier).toBeCloseTo(1.2, 4);
  expect(result.upgradedGain).toBeCloseTo(0.3, 4);
  expect(result.afterCancelGain).toBe(0.25);
  expect(result.cappedEnergy).toBe(result.maxEnergy);
  expect(result.stoppedAtCapacity).toBe(true);
  expect(result.graveStatValue).toBe('×1.20');
  expect(errors).toEqual([]);
});

test('Plague Necromancer stops grave work and follows a new map command', async ({ page }) => {
  const errors = await openGame(page);
  await startPlague(page);
  const result = await page.evaluate(async () => {
    const { tickSettlers } = await import('/js/domains/colony/settlers/index.js');
    const hero = settlers.find(unit => unit.plagueHero);
    game.settlers = [hero];
    game.buildings = [{ type: 'grave', x: hero.x, y: hero.y, rest: 0 }];
    game.corpses = [];
    plague.energy = 0;
    const workSeconds = GAME_CONFIG.graveWork.seconds;
    mouse.x = game.buildings[0].x; mouse.y = game.buildings[0].y; handleCanvasClick();
    tickSettlers(workSeconds);
    const startedWorking = hero.plagueGraveWorkActive;
    const destination = { x: hero.x + 100, y: hero.y + 100 };
    mouse.x = destination.x; mouse.y = destination.y; handleCanvasClick();
    tickSettlers(workSeconds);
    return {
      startedWorking,
      stoppedWorking: !hero.plagueGraveWorkActive,
      cancelledGrave: hero.plagueGraveTarget === null,
      destination: hero.plagueMoveTarget,
      moving: hero.activity === 'plagueMove'
    };
  });
  expect(result.startedWorking).toBe(true);
  expect(result.stoppedWorking).toBe(true);
  expect(result.cancelledGrave).toBe(true);
  expect(result.destination).toMatchObject({ x: expect.any(Number), y: expect.any(Number) });
  expect(result.moving).toBe(true);
  expect(errors).toEqual([]);
});

test('Plague revival shows a brief effect only after a successful resurrection', async ({ page }) => {
  const errors = await openGame(page);
  await startPlague(page);
  const result = await page.evaluate(async () => {
    const { drawPlagueReviveEffects } = await import('/js/domains/factions/undead/index.js');
    const { tickPlague, updatePlagueHud } = await import('/js/modes/plague/plague.rules.js');
    const button = document.getElementById('plague-revive');
    const corpse = game.corpses.find(item => !item.pet);
    if (!corpse) throw new Error('Plague cemetery did not provide a corpse for the revival test');
    game.corpses = [];
    button.click();
    const failedReviveEffects = plague.reviveFx.length;
    corpse.x = settlers.find(unit => unit.plagueHero).x + 10;
    corpse.y = settlers.find(unit => unit.plagueHero).y;
    game.corpses = [corpse];
    plague.reviveTimer = 0;
    plague.energy = plague.maxEnergy;
    updatePlagueHud();
    button.click();
    let arcs = 0;
    const originalArc = ctx.arc;
    ctx.arc = function(...args) { arcs++; return originalArc.apply(this, args); };
    try { drawPlagueReviveEffects(); } finally { ctx.arc = originalArc; }
    const activeEffects = plague.reviveFx.length;
    tickPlague(0.3);
    const persistsDuringEffect = plague.reviveFx.length;
    tickPlague(0.4);
    return { failedReviveEffects, activeEffects, persistsDuringEffect, expiredEffects: plague.reviveFx.length, arcs };
  });
  expect(result.failedReviveEffects).toBe(0);
  expect(result.activeEffects).toBe(1);
  expect(result.persistsDuringEffect).toBe(1);
  expect(result.expiredEffects).toBe(0);
  expect(result.arcs).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('Plague upgrade text fits on a phone screen', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const errors = await openGame(page);
  await startPlague(page);
  await page.click('#plague-upgrades-toggle');
  const result = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('.plague-character-stat')];
    return {
      viewportWidth: document.documentElement.clientWidth,
      overflowingRows: rows.filter(row => row.scrollWidth > row.clientWidth + 1).length,
      offscreenRows: rows.filter(row => row.getBoundingClientRect().right > document.documentElement.clientWidth + 1).length
    };
  });
  expect(result).toEqual({ viewportWidth: 360, overflowingRows: 0, offscreenRows: 0 });
  expect(errors).toEqual([]);
});

test('Plague character stats close button stays intact on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 240, height: 800 });
  const errors = await openGame(page);
  await startPlague(page);
  await page.click('#plague-upgrades-toggle');
  const layout = await page.evaluate(() => {
    const title = document.querySelector('.plague-upgrades-heading h2').getBoundingClientRect();
    const close = document.getElementById('plague-upgrades-close').getBoundingClientRect();
    const icon = document.querySelector('#plague-upgrades-close .ic').getBoundingClientRect();
    return {
      viewportWidth: document.documentElement.clientWidth,
      titleRight: title.right,
      closeLeft: close.left,
      closeRight: close.right,
      closeWidth: close.width,
      iconLeft: icon.left,
      iconRight: icon.right
    };
  });
  expect(layout.closeWidth).toBeGreaterThanOrEqual(36);
  expect(layout.titleRight).toBeLessThanOrEqual(layout.closeLeft);
  expect(layout.closeRight).toBeLessThanOrEqual(layout.viewportWidth);
  expect(layout.iconLeft).toBeGreaterThanOrEqual(layout.closeLeft);
  expect(layout.iconRight).toBeLessThanOrEqual(layout.closeRight);
  expect(errors).toEqual([]);
});

test('Plague enemies switch from the Necromancer to a nearer squad member', async ({ page }) => {
  const errors = await openGame(page);
  await startPlague(page);
  const switched = await page.evaluate(() => {
    const hero = settlers.find(unit => unit.plagueHero);
    const zombie = createSettler('zombie', 990, hero.x + 120, hero.y, { plagueUnit: true, masterId: hero.id });
    settlers.push(zombie);
    const group = { id: 990, aggroTarget: hero, aggroUntil: plague.elapsedTime + 8 };
    plague.groups.push(group);
    const enemy = { x: hero.x + 150, y: hero.y, plagueGroupId: group.id };
    return plagueEnemyTarget(enemy) === zombie;
  });
  expect(switched).toBe(true);
  expect(errors).toEqual([]);
});

test('Endless reapplies its selected wave and card settings after Plague', async ({ page }) => {
  const errors = await openGame(page);
  await page.evaluate(() => showMenuScreen('endless'));
  await page.click('[data-cards="off"]');
  await page.click('[data-wave-interval="custom"]');
  await page.locator('#wave-custom').fill('8'); // (minutes)
  await page.locator('#wave-custom').dispatchEvent('change');
  await startPlague(page);
  await page.evaluate(() => exitToMainMenu());
  await page.evaluate(() => showMenuScreen('modes')); await page.click('#mode-endless');
  await page.click('#play-button');
  await page.waitForFunction(() => gameStarted && !loading && !plagueMode, null, { timeout: 60000 });
  const settings = await page.evaluate(() => ({ waveInterval, waveTimer, cardMode }));
  expect(settings).toMatchObject({ waveInterval: 480, cardMode: false });
  expect(settings.waveTimer).toBeGreaterThan(479.5);
  expect(errors).toEqual([]);
});

for (const viewport of [{ name: 'phone', width: 360, height: 800 }, { name: 'desktop', width: 1280, height: 800 }]) {
test(`Plague top stats show only icons and values on ${viewport.name}`, async ({ page }) => {
  await page.setViewportSize({ width: viewport.width, height: viewport.height });
  const errors = await openGame(page);
  await startPlague(page);
  const stats = await page.locator('.plague-stats').evaluate(panel => {
    const labels = [...panel.querySelectorAll('.plague-stat-label')];
    return {
      labelCount: labels.length,
      labelsRemainAccessible: labels.every(label => getComputedStyle(label).display !== 'none'),
      labelsTakeNoSpace: labels.every(label => label.getBoundingClientRect().width <= 1),
      energy: panel.querySelector('#plague-energy').textContent,
      values: [...panel.querySelectorAll('.plague-stat b')].slice(1).map(value => value.textContent),
      icons: panel.querySelectorAll('.plague-stat > .ic').length
    };
  });
  expect(stats).toEqual({
    labelCount: 3, labelsRemainAccessible: true, labelsTakeNoSpace: true,
    energy: expect.stringMatching(/^\d+\/30$/), values: ['0/8', '1', '0/5'], icons: 3
  });
  expect(errors).toEqual([]);
});
}

test('Plague keeps its own sides, midday and clear weather; Endless\'s come back after it (#404, 10, 11)', async ({ page }) => {
  const errors = await openGame(page);
  await page.evaluate(() => { sides.player.faction = 'demons'; sides.enemy.faction = 'undead'; });
  await startPlague(page);
  const during = await page.evaluate(() => {
    isPaused = false;
    dayTime = 0; weather = { kind: 'rain', level: 1, left: 99, wind: 0, windTo: 0 };
    for (let f = 0; f < 120; f++) update(1 / 60);
    isPaused = true;
    return { player: sides.player.faction, enemy: sides.enemy.faction, night: isNight(), weather: getWeather().kind, hallBlight: isBlighted(townHall.x, townHall.y) };
  });
  expect(during).toEqual({ player: 'undead', enemy: 'humans', night: false, weather: 'clear', hallBlight: false });
  const after = await page.evaluate(() => { exitToMainMenu(); return { player: sides.player.faction, enemy: sides.enemy.faction }; });
  expect(after).toEqual({ player: 'demons', enemy: 'undead' });
  expect(errors).toEqual([]);
});

test('Plague group count is clamped and legacy spawn ranges are discarded', async ({ page }) => {
  const errors = await openGame(page);
  await page.evaluate(() => localStorage.setItem('sovereign-will-plagueChoices', JSON.stringify({
    difficulty: 'hard',
    interval: { custom: true, from: 5, to: 20 },
    groups: { custom: true, from: 2, to: 8 }
  })));
  await page.reload();
  await page.evaluate(() => showMenuScreen('home'));
  await page.evaluate(() => showMenuScreen('modes')); await page.click('#mode-plague');
  await expect(page.locator('#plague-group-count')).toHaveValue('3');
  await expect(page.locator('[data-plague-range]')).toHaveCount(0);
  await expect(page.locator('#plague-group-growth-levels')).toHaveValue('7');
  await page.locator('[data-plague-choice="groupCount"][data-plague-value="custom"]').click();
  await page.locator('#plague-group-count').fill('40');
  await page.locator('#plague-group-count').dispatchEvent('change');
  await expect(page.locator('#plague-group-count')).toHaveValue('10');
  expect(await page.evaluate(() => loadData('plagueChoices', {}).groupCount)).toBe(10);
  expect(await page.evaluate(() => loadData('plagueChoices', {}).groupDelay)).toBe(10);
  await page.locator('[data-plague-choice="groupGrowthLevels"][data-plague-value="custom"]').click();
  await page.locator('#plague-group-growth-levels').fill('5');
  await page.locator('#plague-group-growth-levels').dispatchEvent('change');
  expect(await page.evaluate(() => loadData('plagueChoices', {}).groupGrowthLevels)).toBe(5);
  expect(await page.evaluate(() => plagueSettings.difficulty)).toBe('hard');
  await page.reload();
  await page.evaluate(() => { showMenuScreen('home'); showMenuScreen('modes'); });
  await page.click('#mode-plague');
  await expect(page.locator('#plague-group-growth-levels')).toHaveValue('5');
  await expect(page.locator('#plague-group-growth-levels')).toBeVisible();
  expect(errors).toEqual([]);
});

test('Plague waits 5-15 seconds before the first groups appear', async ({ page }) => {
  const errors = await openGame(page);
  await startPlague(page);
  const result = await page.evaluate(async () => {
    const { restartPlagueGame } = await import('/js/modes/plague/plague.rules.js');
    restartPlagueGame();
    const delay = plague.initialGroupSpawnTimer;
    isPaused = true;
    tickPlague(delay - 0.01);
    return { delay, groupsBeforeDelay: plague.groups.length };
  });
  expect(result.delay).toBeGreaterThanOrEqual(5);
  expect(result.delay).toBeLessThanOrEqual(15);
  expect(result.groupsBeforeDelay).toBe(0);
  expect(errors).toEqual([]);
});

test('Plague fills the starting group count and delays each replacement separately', async ({ page }) => {
  const errors = await openGame(page);
  await page.evaluate(() => showMenuScreen('home'));
  await page.evaluate(() => showMenuScreen('modes')); await page.click('#mode-plague');
  await page.locator('[data-plague-choice="groupCount"][data-plague-value="custom"]').click();
  await page.locator('#plague-group-count').fill('2');
  await page.locator('#plague-group-count').dispatchEvent('change');
  await page.locator('[data-plague-choice="groupDelay"][data-plague-value="custom"]').click();
  await page.locator('#plague-group-delay').fill('5');
  await page.locator('#plague-group-delay').dispatchEvent('change');
  await page.click('#plague-play');
  await page.waitForFunction(() => gameStarted && !loading && plagueMode, null, { timeout: 60000 });
  await page.evaluate(() => {
    isPaused = true;
    plague.groups = [];
    enemies.length = 0;
    plague.groupCount = 2;
    plague.groupDelay = 5;
    plague.pendingGroupSpawns = [];
    plague.initialGroupSpawnTimer = 5;
    tickPlague(0);
  });
  expect(await page.evaluate(() => plague.groups.length)).toBe(0);
  await page.evaluate(() => tickPlague(4.9));
  expect(await page.evaluate(() => plague.groups.length)).toBe(0);
  await page.evaluate(() => tickPlague(0.2));
  expect(await page.evaluate(() => plague.groups.length)).toBe(2);

  await page.evaluate(() => {
    plague.groups[0].killed = plague.groups[0].size;
    tickPlague(0);
  });
  expect(await page.evaluate(() => ({
    groups: plague.groups.length,
    pending: plague.pendingGroupSpawns.map(spawn => spawn.timer)
  }))).toEqual({ groups: 1, pending: [5] });
  await page.evaluate(() => tickPlague(2));
  await page.evaluate(() => {
    plague.groups[0].killed = plague.groups[0].size;
    tickPlague(0);
  });
  expect(await page.evaluate(() => ({
    groups: plague.groups.length,
    pending: plague.pendingGroupSpawns.map(spawn => spawn.timer)
  }))).toEqual({ groups: 0, pending: [3, 5] });
  await page.evaluate(() => tickPlague(3.1));
  expect(await page.evaluate(() => ({
    groups: plague.groups.length,
    pending: plague.pendingGroupSpawns.map(spawn => spawn.timer)
  }))).toEqual({ groups: 1, pending: [1.9] });
  await page.evaluate(() => tickPlague(1.9));
  expect(await page.evaluate(() => plague.groups.length)).toBe(2);

  const grown = await page.evaluate(() => {
    plague.groups = [];
    enemies.length = 0;
    plague.pendingGroupSpawns = [];
    plague.groupCount = 2;
    plague.upgrades = Object.fromEntries(Array.from({ length: 6 }, (_, index) => [`growth-${index}`, 1]));
    plague.initialGroupSpawnTimer = 0;
    tickPlague(0);
    return { level: plagueLevel(), groups: plague.groups.length };
  });
  expect(grown).toEqual({ level: 7, groups: 3 });
  expect(errors).toEqual([]);
});

test('the save list mode wins when loading an incorrectly labelled Plague save', async ({ page }) => {
  const errors = await openGame(page);
  await page.evaluate(() => startPlagueGame());
  await page.waitForFunction(() => gameStarted && !loading && plagueMode, null, { timeout: 60000 });
  await page.evaluate(() => {
    isPaused = true;
    return saveCurrentGame();
  });
  const r = await page.evaluate(async () => {
    const { loadGame, loadSaves, saveDataOf } = await import('/js/modes/endless/endless.saves.js');
    const [key, record] = Object.entries(loadSaves('plague'))[0];
    const data = await saveDataOf(record);
    data.mode = 'endless';
    loadGame(data, key, 'plague');
    // (the first band comes 10-30 s in, give or take its jitter)
    for (let i = 0; i < 60 * 40 && !game.plague?.groups?.length; i++) stepGame(1 / 60);
    return {
      plague: game.plagueMode,
      hud: document.body.dataset.hud,
      waveNum: game.waveNum,
      rafts: game.enemyRafts.length,
      camps: game.enemyCamps.length,
      groups: game.plague?.groups?.length || 0
    };
  });
  expect(r).toMatchObject({ plague: true, hud: 'plague', waveNum: 1, rafts: 0, camps: 0 });
  expect(r.groups).toBeGreaterThanOrEqual(1);
  expect(errors).toEqual([]);
});

test('loaded Plague saves never restore Endless wave or raft state', async ({ page }) => {
  const errors = await openGame(page);
  await page.evaluate(() => startPlagueGame());
  await page.waitForFunction(() => gameStarted && !loading && plagueMode, null, { timeout: 60000 });
  await page.evaluate(() => {
    isPaused = true;
    saveCurrentGame();
  });
  const r = await page.evaluate(async () => {
    const { loadGame, loadSaves, saveDataOf } = await import('/js/modes/endless/endless.saves.js');
    const [key, record] = Object.entries(loadSaves('plague'))[0];
    const data = await saveDataOf(record);
    data.clocks.waveNum = 137;
    data.clocks.waveTimer = 1;
    data.world.enemyCampCount = 3;
    data.world.raidCampId = 'wrong-camp';
    loadGame(data, key, 'plague');
    for (let i = 0; i < 60 * 10; i++) stepGame(1 / 60);
    return {
      waveNum: game.waveNum,
      waveInterval: game.waveInterval,
      enemyRafts: game.enemyRafts.length,
      enemyCamps: game.enemyCamps.length,
      plague: game.plagueMode
    };
  });
  expect(r).toEqual({ waveNum: 1, waveInterval: Infinity, enemyRafts: 0, enemyCamps: 0, plague: true });
  expect(errors).toEqual([]);
});

test('Plague saves are separate and available from its setup and pause menus', async ({ page }) => {
  const errors = await openGame(page);
  await page.evaluate(() => {
    localStorage.removeItem('sovereign-will-saves');
    localStorage.removeItem('sovereign-will-plagueSaves');
    showMenuScreen('home');
  });
  await page.evaluate(() => showMenuScreen('modes')); await page.click('#mode-plague');
  await expect(page.locator('#plague-load')).toBeVisible();
  await page.click('#plague-load');
  await expect(page.locator('#saves-title')).toHaveText('Загрузить игру');
  await expect(page.locator('#save-list [data-save]')).toHaveCount(0);
  await page.click('[data-screen="saves"] [data-back]');
  await page.click('#plague-play');
  await page.waitForFunction(() => gameStarted && !loading && plagueMode, null, { timeout: 60000 });
  await page.click('#btn-pause-toggle');
  await expect(page.locator('#save-game-button')).toBeVisible();
  await page.evaluate(() => {
    game.plague.energy = 17;
    game.plague.upgrades = { testLevel: 3 };
  });
  await page.click('#save-game-button');
  await page.click('#save-new-button');
  await expect(page.locator('#save-status')).toContainText('Сохранено');
  await expect(page.locator('#save-list [data-save]')).toHaveCount(1);
  await expect(page.locator('#save-list [data-save]').first()).toContainText('Уровень 4');
  expect(await page.evaluate(() => ({
    endless: localStorage.getItem('sovereign-will-saves'),
    plagueSaves: JSON.parse(localStorage.getItem('sovereign-will-plagueSaves')),
  }))).toMatchObject({
    endless: null,
    plagueSaves: expect.any(Object)
  });
  const saveMode = await page.evaluate(() => {
    const saves = JSON.parse(localStorage.getItem('sovereign-will-plagueSaves'));
    return { mode: Object.values(saves)[0].mode, level: Object.values(saves)[0].level };
  });
  expect(saveMode).toEqual({ mode: 'plague', level: 4 });

  await page.click('[data-screen="saves"] [data-back]');
  await page.evaluate(() => { game.plague.energy = 2; });
  await page.click('#save-game-button');
  await page.click('#save-list [data-save]');
  await expect.poll(() => page.evaluate(() => [plagueMode, Math.floor(game.plague.energy), isPaused])).toEqual([true, 17, false]);
  await expect(page.locator('#card-offer')).toHaveCount(0);

  await page.click('#btn-pause-toggle');
  await page.click('#exit-to-menu-button');
  await page.evaluate(() => showMenuScreen('modes')); await page.click('#mode-plague');
  await page.click('#plague-load');
  await expect(page.locator('#save-list [data-save]')).toHaveCount(1);
  await expect(page.locator('[data-screen="saves"] [data-back]')).toHaveAttribute('data-back-to', 'plague');
  await page.click('[data-screen="saves"] [data-back]');
  await expect(page.locator('[data-screen="plague"]')).toBeVisible();
  expect(errors).toEqual([]);
});

test('Plague: the dead keep their weapons, a corpse shows its, arrows never run out, its own music by level (#404, 6, 7, 9, 14)', async ({ page }) => {
  const errors = await openGame(page);
  await startPlague(page);
  const r = await page.evaluate(() => {
    const hero = settlers.find(s => s.plagueHero);
    const archer = createSettler('zombie', 991, hero.x + 30, hero.y, { plagueUnit: true, masterId: hero.id, weapon: 'bow', role: 'archer', quiver: true, arrows: 12 });
    settlers.push(archer);
    const en = createConfiguredEnemy({ x: hero.x + 200, y: hero.y }, 'raider'); enemies.push(en);
    archer.attackCooldown = 0;
    performAttack(archer, en.x, en.y);
    const lootBefore = loot.length;
    const swordsman = createSettler('zombie', 992, hero.x - 30, hero.y, { plagueUnit: true, role: 'soldier' });
    swordsman.weapon = 'iron_sword';
    dropSettlerLoot(swordsman);
    addCorpse(swordsman, 'settler', 'zombie');
    const original = ctx.drawImage;
    let drew = 0;
    ctx.drawImage = function (...args) { drew++; return original.apply(this, args); };
    try { drawCorpses(); } finally { ctx.drawImage = original; }
    const tracks = [1, 2, 6].map(cards => { plague.upgrades = { squad_size: cards - 1 }; return Object.keys(musicMix())[0]; });
    return { arrows: archer.arrows, loot: loot.length - lootBefore, corpseWeapon: corpses[corpses.length - 1].weapon, drew: drew > 0, tracks };
  });
  expect(r).toMatchObject({ arrows: 12, loot: 0, corpseWeapon: 'iron_sword', drew: true });
  expect(r.tracks).toEqual(['plague_jig', 'plague_waltz', 'plague_jig']);
  expect(errors).toEqual([]);
});

test('Plague cemetery corpses spawn on free cells around the grave', async ({ page }) => {
  const errors = await openGame(page);
  await startPlague(page);
  const result = await page.evaluate(async () => {
    const { tickPlague } = await import('/js/modes/plague/plague.rules.js');
    const { isTileOccupied } = await import('/js/domains/economy/building/index.js');
    const cemetery = game.buildings.find(building => building.plagueCemetery);
    const initial = game.corpses.filter(corpse => corpse.plagueCemeteryId === cemetery.plagueCemeteryId);
    const initialCorpsesAreFree = initial.every(corpse => !isTileOccupied(corpse.x, corpse.y)) &&
      initial.every((corpse, i) => initial.slice(i + 1).every(other => Math.hypot(corpse.x - other.x, corpse.y - other.y) >= 22));
    game.corpses = game.corpses.filter(corpse => corpse.plagueCemeteryId !== cemetery.plagueCemeteryId ||
      corpse === initial[0]);
    const centre = getGridPos(cemetery.x, cemetery.y);
    const blockedRing = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const x = (centre.gx + dx) * TILE_SIZE + TILE_SIZE / 2;
      const y = (centre.gy + dy) * TILE_SIZE + TILE_SIZE / 2;
      if ((dx + dy) % 2) game.buildings.push({ type: 'wall_wood', x, y, hp: 100, maxHp: 100 });
      else game.waterTiles.push({ x, y });
      blockedRing.push({ x, y });
    }
    const adjacentRingIsBlocked = blockedRing.every(spot => isTileOccupied(spot.x, spot.y));
    cemetery.plagueCorpseTimer = 0;
    const before = new Set(game.corpses);
    tickPlague(1 / 60);
    const spawned = game.corpses.find(corpse => corpse.plagueCemeteryId === cemetery.plagueCemeteryId &&
      !before.has(corpse));
    const spawnedCell = spawned && getGridPos(spawned.x, spawned.y);
    return {
      initialCorpsesAreFree,
      adjacentRingIsBlocked,
      spawned: !!spawned,
      spawnedOnFreeCell: !!spawned && !isTileOccupied(spawned.x, spawned.y),
      spawnedOutsideBlockedRing: !!spawned && !blockedRing.some(spot => Math.hypot(spot.x - spawned.x, spot.y - spawned.y) < 22),
      withinFourCells: !!spawned && Math.max(Math.abs(spawnedCell.gx - centre.gx), Math.abs(spawnedCell.gy - centre.gy)) <= 4
    };
  });
  expect(result).toEqual({
    initialCorpsesAreFree: true,
    adjacentRingIsBlocked: true,
    spawned: true,
    spawnedOnFreeCell: true,
    spawnedOutsideBlockedRing: true,
    withinFourCells: true
  });
  expect(errors).toEqual([]);
});

test('Plague corpses fade away after their lifetime without worms', async ({ page }) => {
  const errors = await openGame(page);
  await startPlague(page);
  const result = await page.evaluate(() => {
    const life = GAME_CONFIG.corpses.seconds;
    const corpse = { x: townHall.x + 60, y: townHall.y + 60, radius: 11, side: 'settler', kind: 'zombie', age: life * 0.6, big: false, wormsTaken: false };
    corpses = [corpse];
    const original = ctx.lineTo;
    let wormLines = 0;
    ctx.lineTo = function (...args) {
      if (String(ctx.strokeStyle) === '#e91e63') wormLines++;
      return original.apply(this, args);
    };
    try { drawCorpses(); } finally { ctx.lineTo = original; }
    updateCorpses(life - corpse.age - 1);
    const remainsBeforeExpiry = corpses.length;
    updateCorpses(2);
    return { wormLines, remainsBeforeExpiry, remainsAfterExpiry: corpses.length };
  });
  expect(result).toEqual({ wormLines: 0, remainsBeforeExpiry: 1, remainsAfterExpiry: 0 });
  expect(errors).toEqual([]);
});
