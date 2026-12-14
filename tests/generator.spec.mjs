import { test, expect } from './helpers.mjs';
import { openGame } from './helpers.mjs';

test('the generator exposes ore, beach wreck, and regrowth settings (#20; #326, 27.10, 18)', async ({ page }) => {
  await openGame(page);
  await page.click('#endless-world-preview');
  await expect(page.locator('[data-screen="generator"]')).toBeVisible();
  const size = await page.locator('[data-screen="generator"]').evaluate(element => ({
    height: element.getBoundingClientRect().height,
    content: element.scrollHeight,
    viewport: innerHeight
  }));
  expect(size.height).toBeLessThanOrEqual(size.viewport * 0.75);
  const r = await page.evaluate(() => {
    const keys = GENERATOR_GROUPS.flatMap(([, k]) => k);
    const fields = [...document.querySelectorAll('#generator-fields .generator-field')].filter(f => f.querySelector('input[data-key]'));
    const labelled = fields.every(f => f.querySelector('span').textContent && !f.querySelector('span').textContent.startsWith('gen.'));
    const covered = keys.every(k => document.querySelector(`#generator-fields input[data-key="${k}"]`));
    const densities = ['ironSpawners', 'coalSpawners'].map(key => {
      const slider = document.querySelector(`#generator-fields input[type="range"][data-key="${key}"]`);
      return { key, value: GAME_CONFIG.map[key], max: slider?.max };
    });
    const wreckFields = [...document.querySelectorAll('#generator-fields input[type="number"][data-key="raftWrecks"]')];
    const wreckGrid = wreckFields[0]?.closest('.generator-grid');
    // (not offered: the config keeps them at none, for the Plague to set, see map.js)
    const smallBiomes = ['savannas', 'savannaRadiusX', 'savannaRadiusY'].some(k =>
      !!document.querySelector(`#generator-fields input[data-key="${k}"]`));
    return { fields: fields.length, keys, labelled, covered, lakes: !!document.querySelector('#generator-fields input[data-key="lakes"]'),
      sections: document.querySelectorAll('#generator-fields h2').length, smallBiomes, densities,
      wreckRange: GAME_CONFIG.map.raftWrecks,
      wreckFields: wreckFields.map(input => ({ value: input.value, min: input.min, max: input.max })),
      wreckCard: wreckFields[0]?.closest('[data-card]')?.dataset.card,
      wreckGroup: wreckGrid?.previousElementSibling?.textContent, beachLabel: t('gen.group.grow.beach') };
  });
  expect(r.keys).toEqual(['ironSpawners', 'coalSpawners', 'orePerSpawner', 'oreSpawnerRadius', 'respawnDelay', 'oreRespawnDelay']);
  expect(r.fields).toBe(r.keys.length + 1);
  expect(r.covered).toBe(true);
  expect(r.labelled).toBe(true);
  expect(r.lakes).toBe(false);
  expect(r.sections).toBe(0);
  expect(r.smallBiomes).toBe(false);
  expect(r.densities).toEqual([
    { key: 'ironSpawners', value: 30, max: '100' },
    { key: 'coalSpawners', value: 30, max: '100' }
  ]);
  expect(r.wreckRange).toEqual({ min: 0, max: 2 });
  expect(r.wreckFields).toEqual([
    { value: '0', min: '0', max: '2' },
    { value: '2', min: '0', max: '2' }
  ]);
  expect(r.wreckCard).toBe('nature');
  expect(r.wreckGroup).toBe(r.beachLabel);
});

test('the generator preview expands to both menu edges and toggles back', async ({ page }) => {
  await openGame(page);
  await page.click('#endless-world-preview');
  const preview = page.locator('[data-screen="generator"] [data-world-preview]');
  const row = page.locator('[data-screen="generator"] .world-preview-row');
  const before = await preview.boundingBox();

  await preview.click();
  await expect(preview).toHaveAttribute('aria-expanded', 'true');
  const expanded = await page.evaluate(() => {
    const menu = document.querySelector('[data-screen="generator"]');
    const panel = menu.querySelector('.world-preview-row .generator-preview');
    const canvas = menu.querySelector('[data-world-preview]').getBoundingClientRect();
    const menuBox = menu.getBoundingClientRect();
    const panelBox = panel.getBoundingClientRect();
    return {
      leftGap: panelBox.left - menuBox.left,
      rightGap: menuBox.right - panelBox.right,
      width: panelBox.width,
      height: panelBox.height,
      canvasWidth: canvas.width,
      canvasHeight: canvas.height,
      rowHeight: panel.parentElement.getBoundingClientRect().height
    };
  });
  expect(expanded.width).toBeGreaterThan(before.width);
  expect(expanded.rowHeight).toBeGreaterThan(before.height);
  expect(Math.abs(expanded.width - expanded.height)).toBeLessThan(1);
  expect(Math.abs(expanded.canvasWidth - (expanded.width - 2))).toBeLessThan(1);
  expect(Math.abs(expanded.canvasHeight - (expanded.height - 2))).toBeLessThan(1);
  expect(Math.abs(expanded.leftGap - expanded.rightGap)).toBeLessThan(1);

  await preview.click();
  await expect(preview).toHaveAttribute('aria-expanded', 'false');
  await expect(row).not.toHaveClass(/preview-expanded/);
});

test('raft wreck count range is bounded and migrates older saved settings', async ({ page }) => {
  await openGame(page);
  await page.click('#endless-world-preview');
  await page.locator('#generator-fields [data-card="nature"] > summary').click();
  const fields = () => page.locator('#generator-fields input[type="number"][data-key="raftWrecks"]');
  await expect(fields()).toHaveCount(2);
  for (const field of [fields().nth(0), fields().nth(1)]) {
    await expect(field).toHaveAttribute('min', '0');
    await expect(field).toHaveAttribute('max', '2');
  }

  await fields().nth(0).fill('9');
  await fields().nth(0).dispatchEvent('change');
  expect(await page.evaluate(() => GAME_CONFIG.map.raftWrecks)).toEqual({ min: 2, max: 2 });
  await fields().nth(1).fill('0');
  await fields().nth(1).dispatchEvent('change');
  expect(await page.evaluate(() => GAME_CONFIG.map.raftWrecks)).toEqual({ min: 0, max: 0 });

  const migrated = await page.evaluate(async () => {
    const { applyMapSettings } = await import('/js/modes/endless/endless.generator.js');
    applyMapSettings({ raftWreckChance: 0 });
    const disabled = { ...GAME_CONFIG.map.raftWrecks };
    applyMapSettings({ raftWreckChance: 3 });
    return {
      disabled,
      enabled: { ...GAME_CONFIG.map.raftWrecks },
      legacySettingRemoved: !Object.prototype.hasOwnProperty.call(GAME_CONFIG.map, 'raftWreckChance')
    };
  });
  expect(migrated).toEqual({
    disabled: { min: 0, max: 0 },
    enabled: { min: 0, max: 2 },
    legacySettingRemoved: true
  });
});

test('the seed chooses a repeatable wreck count within the configured range', async ({ page }) => {
  await openGame(page);
  const counts = await page.evaluate(async () => {
    const { createWorldSeed } = await import('/js/engine/world/rng.js');
    const { getMapCount } = await import('/js/domains/world/world.generator.js');
    GAME_CONFIG.map.raftWrecks = { min: 0, max: 2 };
    const countFor = seed => {
      game.worldSeed = createWorldSeed(seed);
      return getMapCount('raftWrecks', 0);
    };
    const seeds = Array.from({ length: 64 }, (_, index) => `raft-count-${index}`);
    const first = countFor(seeds[17]), second = countFor(seeds[17]);
    return {
      counts: seeds.map(countFor),
      repeat: first === second
    };
  });
  expect(counts.repeat).toBe(true);
  expect(counts.counts.every(count => Number.isInteger(count) && count >= 0 && count <= 2)).toBe(true);
  expect(counts.counts).toContain(0);
  expect(counts.counts).toContain(2);
});

test('beach wreck generation obeys the configured count and is disabled in Plague', async ({ page }) => {
  await openGame(page);
  const generated = await page.evaluate(async () => {
    const { generateMapSteps } = await import('/js/domains/world/world.generator.js');
    GAME_CONFIG.map.raftWrecks = { min: 2, max: 2 };
    game.gameMode = 'endless';
    game.plagueMode = false;
    mapSettings = { cols: 128, rows: 128 };
    window.sim.start('beach-raft-wreck');
    const normal = {
      count: game.raftWrecks.length,
      onBeach: game.raftWrecks.every(wreck => game.beachTiles.some(tile => tile.x === wreck.x && tile.y === wreck.y))
    };

    GAME_CONFIG.map.raftWrecks = { min: 0, max: 0 };
    game.gameMode = 'endless';
    game.plagueMode = false;
    mapSettings = { cols: 128, rows: 128 };
    window.sim.start('beach-raft-wreck-disabled');
    const zeroRangeWrecks = game.raftWrecks.length;

    game.plagueMode = false;
    game.gameMode = 'plague';
    game.COLS = 40;
    game.ROWS = 40;
    game.WORLD_WIDTH = 40 * TILE_SIZE;
    game.WORLD_HEIGHT = 40 * TILE_SIZE;
    townHall.x = game.WORLD_WIDTH / 2;
    townHall.y = game.WORLD_HEIGHT / 2;
    for (const _ of generateMapSteps()) {}
    return { normal, zeroRangeWrecks, plagueWrecks: game.raftWrecks.length };
  });
  expect(generated).toEqual({ normal: { count: 2, onBeach: true }, zeroRangeWrecks: 0, plagueWrecks: 0 });
});

test('guaranteed ore and boars in the player area can be disabled and are saved', async ({ page }) => {
  await openGame(page);
  await page.click('#endless-world-preview');
  const ore = page.locator('#generator-fields [data-key="guaranteedStartOre"]');
  const boars = page.locator('#generator-fields [data-key="guaranteedStartBoars"]');
  const ruin = page.locator('#generator-fields [data-key="guaranteedStartRuin"]');
  await expect(ore).toHaveAttribute('aria-checked', 'true');
  await expect(boars).toHaveAttribute('aria-checked', 'true');
  await expect(ruin).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('#generator-fields > .gen-card').last()).toHaveAttribute('data-card', 'start-area');
  await ore.click();
  await boars.click();
  await ruin.click();
  expect(await page.evaluate(() => {
    const saved = loadData('generator-settings', {});
    return {
      ore: GAME_CONFIG.continent.guaranteedStartOre,
      boars: GAME_CONFIG.continent.guaranteedStartBoars,
      ruin: GAME_CONFIG.continent.guaranteedStartRuin,
      savedOre: saved.continent.guaranteedStartOre,
      savedBoars: saved.continent.guaranteedStartBoars,
      savedRuin: saved.continent.guaranteedStartRuin
    };
  })).toEqual({ ore: false, boars: false, ruin: false, savedOre: false, savedBoars: false, savedRuin: false });

  expect(await page.evaluate(async () => {
    for (const table of Object.values(GAME_CONFIG.continent.grow)) {
      if (Object.hasOwn(table, 'boar')) table.boar = 0;
    }
    mapSettings = { cols: 128, rows: 128 };
    window.sim.start('generator-start-guarantees-off');
    const hall = getGridPos(townHall.x, townHall.y), half = GAME_CONFIG.territory.startTiles / 2;
    const inStart = resource => {
      const { gx, gy } = getGridPos(resource.x, resource.y);
      return gx >= Math.ceil(hall.gx - half) && gx < hall.gx + half &&
        gy >= Math.ceil(hall.gy - half) && gy < hall.gy + half;
    };
    const startingBoars = game.boars.filter(boar => !boar.isCarcass && inStart(boar)).length;
    game.naturalRocks = [];
    const { placeOreSpawners } = await import('/js/domains/world/world.generator.js');
    placeOreSpawners('iron', 1);
    return { startingBoars, fallbackIronSpawners: game.naturalRocks.filter(rock => rock.oreSpawner === 'iron').length };
  })).toEqual({ startingBoars: 0, fallbackIronSpawners: 0 });

  await page.reload();
  await page.evaluate(() => showMenuScreen('endless'));
  await page.click('#endless-world-preview');
  await expect(page.locator('#generator-fields [data-key="guaranteedStartOre"]')).toHaveAttribute('aria-checked', 'false');
  await expect(page.locator('#generator-fields [data-key="guaranteedStartBoars"]')).toHaveAttribute('aria-checked', 'false');
  await expect(page.locator('#generator-fields [data-key="guaranteedStartRuin"]')).toHaveAttribute('aria-checked', 'false');
  await page.click('#preset-pick');
  await page.click('#preset-standard');
  await expect(page.locator('#generator-fields [data-key="guaranteedStartOre"]')).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('#generator-fields [data-key="guaranteedStartBoars"]')).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('#generator-fields [data-key="guaranteedStartRuin"]')).toHaveAttribute('aria-checked', 'true');
});

test('disabling guaranteed start boars still allows biome-generated boars in the player area', async ({ page }) => {
  await openGame(page);
  const count = await page.evaluate(() => {
    GAME_CONFIG.continent.guaranteedStartBoars = false;
    for (const biome of ['grassland', 'forest', 'savanna', 'foothills']) {
      const table = GAME_CONFIG.continent.grow[biome];
      for (const key of Object.keys(table)) table[key] = 0;
      table.boar = 0.1;
    }
    mapSettings = { cols: 96, rows: 96 };
    window.sim.start('biome-boars-in-start-area');
    const hall = getGridPos(townHall.x, townHall.y), half = GAME_CONFIG.territory.startTiles / 2;
    return game.boars.filter(boar => {
      const { gx, gy } = getGridPos(boar.x, boar.y);
      return gx >= Math.ceil(hall.gx - half) && gx < hall.gx + half &&
        gy >= Math.ceil(hall.gy - half) && gy < hall.gy + half;
    }).length;
  });
  expect(count).toBeGreaterThan(0);
});

test('disabling guaranteed start ruins still places the requested number of ruins', async ({ page }) => {
  const errors = await openGame(page);
  const count = await page.evaluate(async () => {
    GAME_CONFIG.continent.guaranteedStartRuin = false;
    game.gameMode = 'editor';
    mapSettings = { cols: 128, rows: 128 };
    window.sim.start('random-ruin-count');
    game.editorRuins = [];
    const { placeEditorRuins } = await import('/js/domains/world/world.generator.js');
    placeEditorRuins(1);
    return game.editorRuins.length;
  });
  expect(count).toBe(1);
  expect(errors).toEqual([]);
});

test('biome sliders redistribute to 100%; nature sliders remain independent chances', async ({ page }) => {
  await openGame(page);
  await page.click('#endless-world-preview');
  const groups = await page.evaluate(() => {
    const readShares = selector => [...document.querySelectorAll(selector)].map(input => Number(input.value));
    const biomeShareKeys = ['forest', 'savanna', 'desert', 'mountains', 'lakes'];
    const rawBiomeTotal = () => biomeShareKeys.reduce((sum, key) => sum + GAME_CONFIG.continent[key], 0);
    const rawGrassland = () => 1 - rawBiomeTotal();
    const rawNatureTotal = () => Object.values(GAME_CONFIG.continent.grow.grassland).reduce((sum, value) => sum + value, 0);
    const biomeSelector = '#generator-fields [data-card="biomes"] input[type="range"]';
    const natureSelector = '#generator-fields [data-card="nature"] .generator-grid:first-of-type input[type="range"]';

    const biomeBefore = readShares(biomeSelector), rawGrasslandBefore = rawGrassland();
    const biomeSlider = document.querySelector(biomeSelector);
    biomeSlider.value = '60';
    biomeSlider.dispatchEvent(new Event('input', { bubbles: true }));
    biomeSlider.dispatchEvent(new Event('change', { bubbles: true }));
    const biomeAfter = readShares(biomeSelector), rawGrasslandAfter = rawGrassland();
    const grasslandSlider = document.querySelectorAll(biomeSelector)[0];
    grasslandSlider.value = '40';
    grasslandSlider.dispatchEvent(new Event('input', { bubbles: true }));
    grasslandSlider.dispatchEvent(new Event('change', { bubbles: true }));
    const biomeAfterGrassland = readShares(biomeSelector), rawGrasslandAfterEdit = rawGrassland();

    const natureBefore = readShares(natureSelector), rawNatureBefore = rawNatureTotal();
    const natureSlider = document.querySelector(natureSelector);
    natureSlider.value = '50';
    natureSlider.dispatchEvent(new Event('input', { bubbles: true }));
    natureSlider.dispatchEvent(new Event('change', { bubbles: true }));
    const nextNatureSlider = document.querySelectorAll(natureSelector)[1];
    nextNatureSlider.value = '100';
    nextNatureSlider.dispatchEvent(new Event('input', { bubbles: true }));
    nextNatureSlider.dispatchEvent(new Event('change', { bubbles: true }));
    const natureAfter = readShares(natureSelector), rawNatureAfter = rawNatureTotal();
    return {
      biome: {
        before: biomeBefore,
        after: biomeAfter,
        afterGrassland: biomeAfterGrassland,
        labels: [...document.querySelectorAll('#generator-fields [data-card="biomes"] .generator-field > span:first-child')]
          .map(label => label.textContent),
        rawGrasslandBefore,
        rawGrasslandAfter,
        rawGrasslandAfterEdit
      },
      nature: { before: natureBefore, after: natureAfter, rawBefore: rawNatureBefore, rawAfter: rawNatureAfter }
    };
  });
  expect(groups.biome.before.reduce((sum, value) => sum + value, 0)).toBeCloseTo(100, 5);
  expect(groups.biome.after.reduce((sum, value) => sum + value, 0)).toBeCloseTo(100, 5);
  expect(groups.biome.before).toHaveLength(6);
  expect(groups.biome.labels).toEqual(['Луга', 'Лес', 'Саванна', 'Пустыня', 'Горы', 'Озёра']);
  expect(groups.biome.rawGrasslandBefore).toBeCloseTo(groups.biome.before[0] / 100, 8);
  expect(groups.biome.rawGrasslandAfter).toBeCloseTo(groups.biome.after[0] / 100, 8);
  expect(groups.biome.after[0]).toBe(60);
  expect(groups.biome.after[1] / groups.biome.before[1]).toBeCloseTo(40 / (100 - groups.biome.before[0]), 1);
  expect(groups.biome.afterGrassland).toHaveLength(6);
  expect(groups.biome.afterGrassland.reduce((sum, value) => sum + value, 0)).toBeCloseTo(100, 5);
  expect(groups.biome.afterGrassland[0]).toBe(40);
  expect(groups.biome.rawGrasslandAfterEdit).toBeCloseTo(0.4, 8);
  expect(groups.nature.after[0]).toBe(50);
  expect(groups.nature.after[1]).toBe(100);
  expect(groups.nature.after.slice(2)).toEqual(groups.nature.before.slice(2));
  expect(groups.nature.rawAfter).toBeGreaterThan(groups.nature.rawBefore);
});

test('percent sliders can also be edited with the adjacent number input', async ({ page }) => {
  await openGame(page);
  await page.click('#endless-world-preview');
  const biomeValue = page.locator('#generator-fields [data-card="biomes"] input.gen-value').first();
  await biomeValue.fill('60');
  await biomeValue.dispatchEvent('change');
  await expect(page.locator('#generator-fields [data-card="biomes"] input[type="range"]').first()).toHaveValue('60');

  const natureSelector = '#generator-fields [data-card="nature"] .generator-grid:first-of-type';
  const natureBefore = await page.locator(`${natureSelector} input[type="range"]`).evaluateAll(inputs =>
    inputs.slice(1).map(input => input.value));
  await page.locator('#generator-fields [data-card="nature"] > summary').click();
  const natureValue = page.locator(`${natureSelector} input.gen-value`).first();
  await natureValue.fill('75');
  await natureValue.dispatchEvent('change');
  const natureAfter = await page.locator(`${natureSelector} input[type="range"]`).evaluateAll(inputs => inputs.map(input => input.value));
  expect(natureAfter[0]).toBe('75');
  expect(natureAfter.slice(1)).toEqual(natureBefore);
});

test('high nature chances still spawn at most one resource per tile', async ({ page }) => {
  await openGame(page);
  const duplicates = await page.evaluate(() => {
    const config = GAME_CONFIG.continent;
    for (const key of ['mountains', 'desert', 'savanna', 'forest', 'lakes']) config[key] = 0;
    for (const table of Object.values(config.grow)) for (const key of Object.keys(table)) table[key] = 0;
    for (const key of Object.keys(config.grow.grassland)) config.grow.grassland[key] = 1;
    mapSettings = { cols: 128, rows: 128 };
    window.sim.start('nature-one-resource-per-tile');

    const coordinateCounts = new Map();
    for (const list of [game.trees, game.cacti, game.boulders, game.grassList, game.berryBushes, game.sticks, game.pebbles]) {
      for (const resource of list) {
        const key = `${resource.x},${resource.y}`;
        coordinateCounts.set(key, (coordinateCounts.get(key) || 0) + 1);
      }
    }
    return Math.max(0, ...coordinateCounts.values());
  });
  expect(duplicates).toBe(1);
});

test('eight continent shapes are shared by Endless, the editor and generator settings, and preview follows the seed', async ({ page }) => {
  await openGame(page);
  const endlessPreview = page.locator('[data-screen="endless"] [data-world-preview]');
  await expect(page.locator('#endless-continent-shape option')).toHaveCount(8);
  const shapeOptions = await page.locator('#endless-continent-shape option').evaluateAll(options =>
    options.map(option => ({ value: option.value, label: option.textContent.trim() })));
  expect(shapeOptions.map(option => option.value)).toEqual(['classic', 'lake', 'linked', 'bays', 'boomerang', 'archipelago', 'crescent', 'star']);
  expect(shapeOptions.every(option => !option.label.toLowerCase().includes('материк'))).toBe(true);
  const previewFrames = await page.locator('[data-world-preview]').evaluateAll(canvases => canvases.map(canvas => {
    const frame = getComputedStyle(canvas.parentElement);
    return { border: frame.borderTopWidth, padding: frame.paddingTop };
  }));
  expect(previewFrames.every(frame => frame.border !== '0px' && frame.padding !== '0px')).toBe(true);
  const firstPreview = await endlessPreview.evaluate(canvas => canvas.toDataURL());
  await page.locator('#seed-input').fill('preview-seed-a');
  const firstSeedPreview = await endlessPreview.evaluate(canvas => ({ seed: canvas.dataset.seed, image: canvas.toDataURL() }));
  await page.locator('#seed-input').fill('preview-seed-b');
  const secondSeedPreview = await endlessPreview.evaluate(canvas => ({ seed: canvas.dataset.seed, image: canvas.toDataURL() }));
  expect(firstSeedPreview.seed).toBe('preview-seed-a');
  expect(secondSeedPreview.seed).toBe('preview-seed-b');
  expect(secondSeedPreview.image).not.toBe(firstPreview);
  expect(secondSeedPreview.image).not.toBe(firstSeedPreview.image);

  await page.locator('[data-continent-shape-options="endless-continent-shape"] [data-shape="lake"]').click();
  await expect(page.locator('#endless-continent-shape')).toHaveValue('lake');
  expect(await page.evaluate(() => GAME_CONFIG.continent.shape)).toBe('lake');
  await page.evaluate(() => showMenuScreen('editor'));
  await page.locator('[data-continent-shape-options="editor-continent-shape"] [data-shape="star"]').click();
  await expect(page.locator('#editor-continent-shape')).toHaveValue('star');
  expect(await page.evaluate(() => GAME_CONFIG.continent.shape)).toBe('star');
  await page.click('[data-screen="editor"] [data-world-preview]');
  await expect(page.locator('#generator-continent-shape')).toHaveValue('star');
  await expect(page.locator('#generator-continent-shape option[value="archipelago"]')).toHaveText('Архипелаг');
  await page.locator('[data-continent-shape-options="generator-continent-shape"] [data-shape="archipelago"]').click();
  await expect(page.locator('#generator-continent-shape')).toHaveValue('archipelago');
  expect(await page.evaluate(() => loadData('generator-settings', {}).continent.shape)).toBe('archipelago');
  const islandSlider = page.locator('#generator-fields [data-card="land"] input[type="range"]').nth(1);
  await islandSlider.fill('72');
  await islandSlider.dispatchEvent('change');
  expect(await page.evaluate(() => [GAME_CONFIG.continent.islands, loadData('generator-settings', {}).continent.islands])).toEqual([0.72, 0.72]);
  await expect(page.locator('[data-screen="generator"] [data-world-preview]')).toHaveAttribute('data-shape', 'archipelago');
  await page.locator('#generator-fields [data-card="land"] input[type="range"]').nth(1).fill('35');
  await page.locator('#generator-fields [data-card="land"] input[type="range"]').nth(1).dispatchEvent('change');
  await page.evaluate(() => showMenuScreen('endless'));
  await expect(page.locator('#endless-continent-shape')).toHaveValue('archipelago');
  await page.evaluate(() => showMenuScreen('editor'));
  await expect(page.locator('#editor-continent-shape')).toHaveValue('archipelago');
});

test('the generator shares the seed input, reroll and copy controls', async ({ page }) => {
  await openGame(page);
  await page.click('#endless-world-preview');
  const seedPanel = page.locator('[data-screen="generator"] #seed-settings');
  await expect(seedPanel).toBeVisible();
  await expect(seedPanel.locator('#seed-input')).toBeVisible();
  await expect(seedPanel.locator('#seed-reroll')).toBeVisible();
  await expect(seedPanel.locator('#seed-copy')).toBeVisible();
  expect(await page.locator('#seed-settings').count()).toBe(1);

  await seedPanel.locator('#seed-input').fill('generator-seed');
  await expect(page.locator('[data-screen="generator"] [data-world-preview]')).toHaveAttribute('data-seed', 'generator-seed');
  await seedPanel.locator('#seed-reroll').click();
  const rerolledSeed = await seedPanel.locator('#seed-input').inputValue();
  expect(rerolledSeed).not.toBe('generator-seed');
  await expect(page.locator('[data-screen="generator"] [data-world-preview]')).toHaveAttribute('data-seed', rerolledSeed);

  await page.evaluate(() => {
    window.seedClipboardValue = null;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: value => { window.seedClipboardValue = value; return Promise.resolve(); } }
    });
  });
  await seedPanel.locator('#seed-copy').click();
  await expect.poll(() => page.evaluate(() => window.seedClipboardValue)).toBe(rerolledSeed);
});

test('mobile continent menus fit four shape choices per row and do not scroll into blank space', async ({ page }) => {
  await openGame(page);
  await page.setViewportSize({ width: 390, height: 844 });
  for (const screenName of ['endless', 'editor']) {
    await page.evaluate(name => showMenuScreen(name), screenName);
    const layout = await page.evaluate(name => {
      const menu = document.getElementById('main-menu');
      const panel = document.querySelector(`[data-screen="${name}"]`);
      const choices = panel.querySelector('.continent-shape-options');
      const options = [...choices.querySelectorAll('[data-shape]')];
      panel.scrollTop = panel.scrollHeight;
      const lastContent = [...panel.children].filter(child =>
        !child.hidden && getComputedStyle(child).display !== 'none').slice(-1)[0];
      const bottomGap = panel.getBoundingClientRect().bottom - lastContent.getBoundingClientRect().bottom -
        Number.parseFloat(getComputedStyle(panel).paddingBottom);
      return {
        menuScroll: menu.scrollHeight,
        menuHeight: menu.clientHeight,
        bottomGap,
        columns: getComputedStyle(choices).gridTemplateColumns.split(' ').length,
        overflowingOptions: options.filter(option => option.scrollWidth > option.clientWidth).length
      };
    }, screenName);
    expect(layout.menuScroll).toBeLessThanOrEqual(layout.menuHeight + 1);
    expect(layout.bottomGap).toBeLessThanOrEqual(8);
    expect(layout.columns).toBe(4);
    expect(layout.overflowingOptions).toBe(0);
  }
});

test('each continent shape produces its own seeded land outline', async ({ page }) => {
  test.setTimeout(60000);
  await openGame(page);
  const outlines = await page.evaluate(() => {
    const shapes = ['classic', 'linked', 'lake', 'bays', 'boomerang', 'archipelago', 'crescent', 'star'];
    const results = [];
    for (const shape of shapes) {
      GAME_CONFIG.continent.shape = shape;
      mapSettings = { cols: 128, rows: 128 };
      window.sim.start('same-shape-seed');
      const water = new Set(waterTiles.map(tile => `${tile.x},${tile.y}`));
      const waterGrid = new Set(waterTiles.map(tile => {
        const { gx, gy } = getGridPos(tile.x, tile.y);
        return `${gx},${gy}`;
      }));
      const sand = new Set([...beachTiles, ...desertTiles].map(tile => {
        const { gx, gy } = getGridPos(tile.x, tile.y);
        return `${gx},${gy}`;
      }));
      const isolatedSand = [];
      for (let gy = 1; gy < game.ROWS - 1; gy++) for (let gx = 1; gx < game.COLS - 1; gx++) {
        const key = `${gx},${gy}`;
        if (sand.has(key) && !waterGrid.has(key) &&
            waterGrid.has(`${gx - 1},${gy}`) && waterGrid.has(`${gx + 1},${gy}`) &&
            waterGrid.has(`${gx},${gy - 1}`) && waterGrid.has(`${gx},${gy + 1}`)) isolatedSand.push(key);
      }
      let outline = '';
      for (let gy = 0; gy < 128; gy += 4) for (let gx = 0; gx < 128; gx += 4) {
        outline += water.has(`${gx * TILE_SIZE + 15},${gy * TILE_SIZE + 15}`) ? '0' : '1';
      }
      results.push({ shape, outline, landShare: (128 * 128 - waterTiles.length) / (128 * 128), isolatedSand });
    }
    GAME_CONFIG.continent.shape = 'classic';
    mapSettings = { cols: 40, rows: 40 };
    return results;
  });
  expect(new Set(outlines.map(map => map.outline)).size).toBe(8);
  expect(outlines.every(map => map.landShare > 0.1 && map.landShare < 0.8)).toBe(true);
  expect(outlines.map(map => map.isolatedSand)).toEqual(outlines.map(() => []));
});

test('the generated world preview removes isolated land tiles from its map grid', async ({ page }) => {
  await openGame(page);
  const isolatedLand = [];
  for (const size of [128, 192, 256]) {
    await page.locator(`[data-screen="endless"] [data-map-size="${size}"]`).click();
    isolatedLand.push(...await page.evaluate(async size => {
      const { renderWorldPreviews } = await import('/js/modes/menu/menu.preview.js');
      const shapes = ['classic', 'lake', 'linked', 'bays', 'boomerang', 'archipelago', 'crescent', 'star'];
      const cols = size, rows = size;
      return shapes.map(shape => {
        renderWorldPreviews(`isolated-preview-${shape}`, shape, { shape, islands: 0.5 });
        const canvas = document.querySelector('[data-screen="endless"] [data-world-preview]');
        const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
        const scale = Math.min((canvas.width - 1) / (cols - 1), (canvas.height - 1) / (rows - 1));
        const left = (canvas.width - (cols - 1) * scale) / 2;
        const top = (canvas.height - (rows - 1) * scale) / 2;
        const land = new Uint8Array(cols * rows);
        for (let gy = 0; gy < rows; gy++) for (let gx = 0; gx < cols; gx++) {
          const x = Math.floor(left + gx * scale), y = Math.floor(top + gy * scale);
          const offset = (y * canvas.width + x) * 4;
          const isWater = data[offset] < 40 && data[offset + 1] < 90 && data[offset + 2] > data[offset + 1];
          land[gy * cols + gx] = isWater ? 0 : 1;
        }
        const isolated = [];
        for (let gy = 1; gy < rows - 1; gy++) for (let gx = 1; gx < cols - 1; gx++) {
          const i = gy * cols + gx;
          if (land[i] && !land[i - 1] && !land[i + 1] && !land[i - cols] && !land[i + cols])
            isolated.push(`${gx},${gy}`);
        }
        return { size, shape, isolated };
      });
    }, size));
  }
  expect(isolatedLand.every(map => map.isolated.length === 0), JSON.stringify(isolatedLand)).toBe(true);
});

test('isolated land removal is a saved generator switch and is absent from Plague settings', async ({ page }) => {
  await openGame(page);
  await page.evaluate(() => localStorage.removeItem('generator-settings'));
  await page.reload();
  await page.evaluate(() => showMenuScreen('endless'));
  await page.locator('[data-screen="endless"] [data-map-size="192"]').click();
  await page.click('#endless-world-preview');

  const toggle = page.locator('#generator-fields [data-key="removeIsolatedLandCells"]');
  await expect(toggle.locator('..').locator('span')).toHaveCSS('color', 'rgb(255, 255, 255)');
  await expect(toggle).toHaveAttribute('role', 'switch');
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  expect(await page.evaluate(() => ({
    setting: GAME_CONFIG.continent.removeIsolatedLandCells,
    saved: loadData('generator-settings').continent.removeIsolatedLandCells
  }))).toEqual({ setting: false, saved: false });
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', 'false');

  const previewIslands = await page.evaluate(async () => {
    showMenuScreen('endless');
    GAME_CONFIG.continent.shape = 'lake';
    GAME_CONFIG.continent.islands = 0.5;
    const { renderWorldPreviews } = await import('/js/modes/menu/menu.preview.js');
    renderWorldPreviews('isolated-preview-lake', 'lake', GAME_CONFIG.continent);
    const canvas = document.querySelector('#endless-world-preview');
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    const land = new Uint8Array(canvas.width * canvas.height);
    for (let i = 0; i < land.length; i++) {
      const offset = i * 4;
      const isWater = data[offset] < 40 && data[offset + 1] < 90 && data[offset + 2] > data[offset + 1];
      land[i] = isWater ? 0 : 1;
    }
    let count = 0;
    for (let y = 1; y < canvas.height - 1; y++) for (let x = 1; x < canvas.width - 1; x++) {
      const i = y * canvas.width + x;
      if (land[i] && !land[i - 1] && !land[i + 1] && !land[i - canvas.width] && !land[i + canvas.width]) count++;
    }
    return count;
  });
  expect(previewIslands).toBeGreaterThan(0);

  await page.reload();
  await page.evaluate(() => showMenuScreen('endless'));
  await page.click('#endless-world-preview');
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await page.click('#preset-pick');
  await page.click('#preset-standard');
  await expect(toggle).toHaveAttribute('aria-checked', 'true');

  await page.evaluate(async () => {
    const { openGenerator } = await import('/js/modes/endless/endless.generator.js');
    openGenerator('plague');
  });
  await expect(page.locator('#generator-fields [data-key="removeIsolatedLandCells"]')).toHaveCount(0);
});

test('disabling isolated land removal preserves isolated sand in generated maps', async ({ page }) => {
  const errors = await openGame(page);
  const isolatedSand = await page.evaluate(() => {
    GAME_CONFIG.continent.shape = 'lake';
    GAME_CONFIG.continent.removeIsolatedLandCells = false;
    mapSettings = { cols: 128, rows: 128 };
    window.sim.start('same-shape-seed');
    const water = new Set(game.waterTiles.map(tile => {
      const { gx, gy } = getGridPos(tile.x, tile.y);
      return `${gx},${gy}`;
    }));
    const sand = new Set([...game.beachTiles, ...game.desertTiles].map(tile => {
      const { gx, gy } = getGridPos(tile.x, tile.y);
      return `${gx},${gy}`;
    }));
    const isolated = [];
    for (let gy = 1; gy < game.ROWS - 1; gy++) for (let gx = 1; gx < game.COLS - 1; gx++) {
      const key = `${gx},${gy}`;
      if (sand.has(key) && !water.has(key) &&
          water.has(`${gx - 1},${gy}`) && water.has(`${gx + 1},${gy}`) &&
          water.has(`${gx},${gy - 1}`) && water.has(`${gx},${gy + 1}`)) isolated.push(key);
    }
    return isolated;
  });
  expect(isolatedSand.length).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('the great lake preview grows its seeded island with the island setting', async ({ page }) => {
  await openGame(page);
  const result = await page.evaluate(async () => {
    showMenuScreen('endless');
    const { centralLakeIslandThresholdForSeed } = await import('/js/engine/world/continent-shape.js');
    const { renderWorldPreviews } = await import('/js/modes/menu/menu.preview.js');
    const seed = 'great-lake-preview-island';
    const threshold = centralLakeIslandThresholdForSeed(seed);
    const center = islands => {
      GAME_CONFIG.continent.shape = 'lake';
      GAME_CONFIG.continent.islands = islands;
      renderWorldPreviews(seed, 'lake', GAME_CONFIG.continent);
      const canvas = document.querySelector('[data-screen="endless"] [data-world-preview]');
      const [red, green, blue] = canvas.getContext('2d').getImageData(96, 96, 1, 1).data;
      return blue > red && blue > green ? 'water' : 'land';
    };
    return { belowThreshold: center(threshold), full: center(1) };
  });
  expect(result.belowThreshold).toBe('water');
  expect(result.full).toBe('land');
});

test('a generated non-continent map has a one-tile water border', async ({ page }) => {
  await openGame(page);
  const border = await page.evaluate(() => {
    mapSettings = { cols: 60, rows: 60 };
    window.sim.start('water-border');
    const water = new Set(waterTiles.map(tile => `${Math.floor(tile.x / TILE_SIZE)},${Math.floor(tile.y / TILE_SIZE)}`));
    let edgeWater = 0;
    for (let gx = 0; gx < COLS; gx++) {
      if (!water.has(`${gx},0`) || !water.has(`${gx},${ROWS - 1}`)) return false;
      edgeWater += 2;
    }
    for (let gy = 1; gy < ROWS - 1; gy++) {
      if (!water.has(`0,${gy}`) || !water.has(`${COLS - 1},${gy}`)) return false;
      edgeWater += 2;
    }
    return edgeWater === 2 * COLS + 2 * ROWS - 4;
  });
  expect(border).toBe(true);
});

test('water beside the town hall clears its walkable buffer and makes a one-tile beach ring', async ({ page }) => {
  const errors = await openGame(page);
  const result = await page.evaluate(async () => {
    game.gameMode = 'endless';
    mapSettings = { cols: 60, rows: 60 };
    window.sim.start('town-hall-water');
    const { generateMapSteps } = await import('/js/domains/world/world.generator.js');
    const generation = generateMapSteps();
    for (let i = 0; i < 6; i++) generation.next();

    game.ruinCount = 0;
    game.desertRegion = null;
    game.desertTiles = [];
    game.savannaTiles = [];
    game.beachTiles = [];
    game.waterTiles = [];
    const hall = getGridPos(townHall.x, townHall.y);
    for (let gy = hall.gy - 3; gy <= hall.gy + 2; gy++) {
      for (let gx = hall.gx - 3; gx <= hall.gx + 2; gx++) {
        if (gx >= hall.gx - 1 && gx <= hall.gx && gy >= hall.gy - 1 && gy <= hall.gy) continue;
        game.waterTiles.push({
          x: gx * TILE_SIZE + 15,
          y: gy * TILE_SIZE + 15,
          isFishing: false,
          fishTimer: 0,
          fishCount: GAME_CONFIG.fishing.fishCapacity,
          fishRegrowTimer: 0
        });
      }
    }
    for (let gy = hall.gy - 8; gy <= hall.gy + 8; gy++) {
      for (let gx = hall.gx - 8; gx <= hall.gx + 8; gx++) {
        if (gx < hall.gx - 3 || gx > hall.gx + 2 || gy < hall.gy - 3 || gy > hall.gy + 2) {
          game.desertTiles.push({ x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 });
        }
      }
    }
    resetTileIndex();
    generation.next();

    const water = new Set(game.waterTiles.map(tile => {
      const { gx, gy } = getGridPos(tile.x, tile.y);
      return `${gx},${gy}`;
    }));
    const beaches = new Set(game.beachTiles.map(tile => {
      const { gx, gy } = getGridPos(tile.x, tile.y);
      return `${gx},${gy}`;
    }));
    const buffer = [];
    for (let gy = hall.gy - 2; gy <= hall.gy + 1; gy++) {
      for (let gx = hall.gx - 2; gx <= hall.gx + 1; gx++) buffer.push(`${gx},${gy}`);
    }
    const footprint = [];
    for (let gy = hall.gy - 1; gy <= hall.gy; gy++) {
      for (let gx = hall.gx - 1; gx <= hall.gx; gx++) footprint.push(`${gx},${gy}`);
    }
    const desertFootprint = game.desertTiles.filter(tile => {
      const { gx, gy } = getGridPos(tile.x, tile.y);
      return footprint.includes(`${gx},${gy}`);
    }).length;
    return {
      waterInBuffer: buffer.filter(key => water.has(key)).length,
      beachInBuffer: buffer.filter(key => beaches.has(key)).length,
      desertFootprint
    };
  });
  expect(result.waterInBuffer).toBe(0);
  expect(result.beachInBuffer).toBeGreaterThanOrEqual(12);
  expect(result.desertFootprint).toBe(0);
  expect(errors).toEqual([]);
});

test('the town hall only clears a short path to a substantial island', async ({ page }) => {
  const errors = await openGame(page);
  const result = await page.evaluate(async () => {
    const { clearTownHallWater } = await import('/js/domains/world/world.generator.js');
    const run = (seed, island, extraLand = []) => {
      mapSettings = { cols: 128, rows: 128 };
      game.gameMode = 'endless';
      window.sim.start(seed);
      game.gameMode = 'endless';
      game.plagueMode = false;
      for (const list of ['waterTiles', 'beachTiles', 'desertTiles', 'savannaTiles', 'naturalRocks',
        'ironOres', 'coalOres', 'trees', 'cacti', 'boulders', 'ruinWalls', 'buildings', 'enemyTents']) {
        game[list] = [];
      }
      const hall = getGridPos(townHall.x, townHall.y);
      for (let gy = 0; gy < game.ROWS; gy++) {
        for (let gx = 0; gx < game.COLS; gx++) {
          const islandTile = gx >= hall.gx + island.dx && gx < hall.gx + island.dx + island.width &&
            gy >= hall.gy + island.dy && gy < hall.gy + island.dy + island.height;
          const extraLandTile = extraLand.some(land => gx >= hall.gx + land.dx &&
            gx < hall.gx + land.dx + land.width && gy >= hall.gy + land.dy &&
            gy < hall.gy + land.dy + land.height);
          if (islandTile || extraLandTile) continue;
          game.waterTiles.push({ x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 });
        }
      }
      resetTileIndex();
      const waterBefore = game.waterTiles.filter(tile => !isWithinTownHallBuffer(tile.x, tile.y)).length;
      clearTownHallWater();
      const waterAfter = game.waterTiles.filter(tile => !isWithinTownHallBuffer(tile.x, tile.y)).length;
      return waterBefore - waterAfter;
    };
    return {
      tinyIslandPath: run('tiny-island-path', { dx: 8, dy: 0, width: 2, height: 2 }),
      narrowIslandPath: run('narrow-island-path', { dx: 8, dy: -4, width: 1, height: 9 }),
      distantIslandPath: run('distant-island-path', { dx: 18, dy: -1, width: 3, height: 3 }),
      distantShorePath: run('distant-shore-path', { dx: 13, dy: -1, width: 3, height: 3 },
        [{ dx: 2, dy: 0, width: 9, height: 1 }]),
      nearbyIslandPath: run('nearby-island-path', { dx: 8, dy: -1, width: 3, height: 3 })
    };
  });
  expect(result.tinyIslandPath).toBe(0);
  expect(result.narrowIslandPath).toBe(0);
  expect(result.distantIslandPath).toBe(0);
  expect(result.distantShorePath).toBe(0);
  expect(result.nearbyIslandPath).toBeGreaterThan(0);
  expect(result.nearbyIslandPath).toBeLessThanOrEqual(8);
  expect(errors).toEqual([]);
});

test('island intensity forms detached land on every continent shape and keeps starts on the main land', async ({ page }) => {
  await openGame(page);
  const results = await page.evaluate(() => {
    const output = {};
    const lakes = GAME_CONFIG.continent.lakes;
    GAME_CONFIG.continent.lakes = 0;
    for (const shape of ['classic', 'lake', 'linked', 'bays', 'boomerang', 'archipelago', 'crescent', 'star']) {
      GAME_CONFIG.continent.shape = shape;
      GAME_CONFIG.continent.islands = shape === 'star' ? 0.35 : 1;
      mapSettings = { cols: 128, rows: 128 };
      window.sim.start(`islands-${shape}`);
      const water = new Set(waterTiles.map(tile => `${tile.x},${tile.y}`));
      const components = new Int32Array(128 * 128).fill(-1), sizes = [];
      for (let start = 0; start < components.length; start++) {
        const x = start % 128, y = Math.floor(start / 128);
        if (components[start] !== -1 || water.has(`${x * TILE_SIZE + 15},${y * TILE_SIZE + 15}`)) continue;
        const component = sizes.length;
        const queue = [start];
        components[start] = component;
        for (let head = 0; head < queue.length; head++) {
          const current = queue[head], gx = current % 128, gy = Math.floor(current / 128);
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nx = gx + dx, ny = gy + dy;
            if (nx < 0 || ny < 0 || nx >= 128 || ny >= 128) continue;
            const next = ny * 128 + nx;
            if (components[next] !== -1 || water.has(`${nx * TILE_SIZE + 15},${ny * TILE_SIZE + 15}`)) continue;
            components[next] = component;
            queue.push(next);
          }
        }
        sizes.push(queue.length);
      }
      const hallIndex = Math.floor(townHall.y / TILE_SIZE) * 128 + Math.floor(townHall.x / TILE_SIZE);
      const largest = sizes.indexOf(Math.max(...sizes));
      output[shape] = {
        islands: sizes.filter(size => size >= 30).length,
        startOnLand: !water.has(`${townHall.x + 15},${townHall.y + 15}`),
        startOnLargest: components[hallIndex] === largest
      };
    }
    GAME_CONFIG.continent.shape = 'classic';
    GAME_CONFIG.continent.islands = 0.35;
    GAME_CONFIG.continent.lakes = lakes;
    mapSettings = { cols: 40, rows: 40 };
    return output;
  });
  for (const shape of Object.keys(results)) {
    expect(results[shape].islands, shape).toBeGreaterThan(1);
    expect(results[shape].startOnLand, shape).toBe(true);
    expect(results[shape].startOnLargest, shape).toBe(true);
  }
});

test('the continent lake setting increases lake area for the same seed', async ({ page }) => {
  await openGame(page);
  await page.evaluate(() => { GAME_CONFIG.continent.shape = 'classic'; GAME_CONFIG.continent.lakes = 0; });
  await page.click('#endless-world-preview');
  const previewLakes = await page.evaluate(() => {
    const canvas = document.querySelector('[data-screen="generator"] [data-world-preview]');
    const waterCounts = () => {
      const { width, height } = canvas;
      const pixels = canvas.getContext('2d').getImageData(0, 0, width, height).data;
      const isWater = pixel => pixels[pixel] >= 25 && pixels[pixel] <= 34 &&
        pixels[pixel + 1] >= 55 && pixels[pixel + 1] <= 79 &&
        pixels[pixel + 2] >= 75 && pixels[pixel + 2] <= 104;
      let total = 0;
      for (let pixel = 0; pixel < pixels.length; pixel += 4) if (isWater(pixel)) total++;
      const seen = new Uint8Array(width * height), queue = new Int32Array(width * height);
      let head = 0, tail = 0;
      const addEdge = index => {
        if (seen[index] || !isWater(index * 4)) return;
        seen[index] = 1;
        queue[tail++] = index;
      };
      for (let x = 0; x < width; x++) {
        addEdge(x);
        addEdge((height - 1) * width + x);
      }
      for (let y = 0; y < height; y++) {
        addEdge(y * width);
        addEdge(y * width + width - 1);
      }
      while (head < tail) {
        const index = queue[head++], x = index % width, y = Math.floor(index / width);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const next = ny * width + nx;
          if (!seen[next] && isWater(next * 4)) {
            seen[next] = 1;
            queue[tail++] = next;
          }
        }
      }
      return { total, connected: tail };
    };
    const before = waterCounts();
    const sliders = [...document.querySelectorAll('#generator-fields [data-card="biomes"] input[type="range"]')];
    const biomeShareKeys = ['forest', 'savanna', 'desert', 'mountains', 'lakes'];
    const otherBiomeTotal = biomeShareKeys.reduce((sum, key) => sum + GAME_CONFIG.continent[key], 0);
    const initialTotal = otherBiomeTotal + Math.max(0, 1 - otherBiomeTotal);
    const slider = sliders[5];
    slider.value = '75';
    slider.dispatchEvent(new Event('input', { bubbles: true }));
    slider.dispatchEvent(new Event('change', { bubbles: true }));
    return {
      before,
      after: waterCounts(),
      setting: GAME_CONFIG.continent.lakes,
      initialTotal
    };
  });
  expect(previewLakes.setting).toBeCloseTo(previewLakes.initialTotal * 0.75, 8);
  expect(previewLakes.after.total).toBeGreaterThan(previewLakes.before.total);
  expect(previewLakes.after.connected).toBeGreaterThan(previewLakes.before.connected);
  const lakeTiles = await page.evaluate(() => {
    GAME_CONFIG.continent.shape = 'classic';
    const result = {};
    for (const share of [0, 0.025, 0.25, 0.75]) {
      GAME_CONFIG.continent.lakes = share;
      mapSettings = { cols: 128, rows: 128 };
      window.sim.start('user-lake-check');
      result[String(share)] = waterTiles.filter(tile => !tile.isOcean).length;
    }
    return result;
  });
  expect(lakeTiles['0']).toBe(0);
  expect(lakeTiles['0.025']).toBeGreaterThan(0);
  expect(lakeTiles['0.25']).toBeGreaterThan(lakeTiles['0.025']);
  expect(lakeTiles['0.75']).toBeGreaterThan(lakeTiles['0.25']);
  const lakeDistribution = await page.evaluate(() => {
    GAME_CONFIG.continent.shape = 'classic';
    GAME_CONFIG.continent.lakes = 0.75;
    mapSettings = { cols: 128, rows: 128 };
    window.sim.start('user-lake-check');
    const hall = getGridPos(townHall.x, townHall.y), half = GAME_CONFIG.territory.startTiles / 2;
    const lakes = waterTiles.filter(tile => !tile.isOcean);
    const water = new Uint8Array(game.COLS * game.ROWS), lakeWater = new Uint8Array(water.length);
    for (const tile of waterTiles) {
      const { gx, gy } = getGridPos(tile.x, tile.y), i = gy * game.COLS + gx;
      water[i] = 1;
      if (!tile.isOcean) lakeWater[i] = 1;
    }
    const visited = new Uint8Array(water.length), queue = new Int32Array(water.length);
    let tinyLakeIslands = 0;
    for (let start = 0; start < water.length; start++) {
      if (water[start] || visited[start]) continue;
      let head = 0, tail = 0;
      queue[tail++] = start;
      visited[start] = 1;
      while (head < tail) {
        const i = queue[head++], gx = i % game.COLS, gy = Math.floor(i / game.COLS);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const x = gx + dx, y = gy + dy;
          if (x < 0 || y < 0 || x >= game.COLS || y >= game.ROWS) continue;
          const next = y * game.COLS + x;
          if (!water[next] && !visited[next]) { visited[next] = 1; queue[tail++] = next; }
        }
      }
      if (tail > 3) continue;
      let enclosed = true;
      for (let i = 0; i < tail; i++) {
        const gx = queue[i] % game.COLS, gy = Math.floor(queue[i] / game.COLS);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const x = gx + dx, y = gy + dy;
          if (x < 0 || y < 0 || x >= game.COLS || y >= game.ROWS || !lakeWater[y * game.COLS + x]) enclosed = false;
        }
      }
      if (enclosed) tinyLakeIslands++;
    }
    const inStartZone = lakes.filter(tile => {
      const { gx, gy } = getGridPos(tile.x, tile.y);
      return gx >= Math.ceil(hall.gx - half) && gx < Math.ceil(hall.gx + half) &&
        gy >= Math.ceil(hall.gy - half) && gy < Math.ceil(hall.gy + half);
    }).length;
    const hallBuffer = lakes.filter(tile => isWithinTownHallBuffer(tile.x, tile.y)).length;
    return {
      hallBuffer,
      inStartZone,
      outsideStartZone: lakes.length - inStartZone,
      tinyLakeIslands
    };
  });
  expect(lakeDistribution.hallBuffer).toBe(0);
  expect(lakeDistribution.inStartZone).toBeGreaterThan(0);
  expect(lakeDistribution.outsideStartZone).toBeGreaterThan(0);
  expect(lakeDistribution.tinyLakeIslands).toBe(0);
});

test('the archipelago island setting allows detached land', async ({ page }) => {
  await openGame(page);
  const result = await page.evaluate(() => {
    GAME_CONFIG.continent.shape = 'archipelago';
    GAME_CONFIG.continent.lakes = 0;
    mapSettings = { cols: 128, rows: 128 };
    window.sim.start('connected-archipelago');
    const water = new Set(waterTiles.map(({ x, y }) => `${Math.round((x - 15) / TILE_SIZE)},${Math.round((y - 15) / TILE_SIZE)}`));
    const land = [];
    for (let gy = 0; gy < game.ROWS; gy++) {
      for (let gx = 0; gx < game.COLS; gx++) {
        if (!water.has(`${gx},${gy}`)) land.push(gy * game.COLS + gx);
      }
    }
    const seen = new Uint8Array(game.COLS * game.ROWS);
    const queue = [land[0]];
    seen[land[0]] = 1;
    for (let head = 0; head < queue.length; head++) {
      const i = queue[head], gx = i % game.COLS, gy = Math.floor(i / game.COLS);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const x = gx + dx, y = gy + dy;
        if (x < 0 || y < 0 || x >= game.COLS || y >= game.ROWS) continue;
        const next = y * game.COLS + x;
        if (seen[next] || water.has(`${x},${y}`)) continue;
        seen[next] = 1;
        queue.push(next);
      }
    }
    return { land: land.length, connected: queue.length };
  });
  expect(result.land).toBeGreaterThan(0);
  expect(result.connected).toBeLessThan(result.land);
});

test('ore density changed in the generator shapes the next map; Standard puts it back (#20)', async ({ page }) => {
  await openGame(page);
  await page.click('#endless-world-preview');
  const spawners = () => page.evaluate(() => {
    mapSettings = { cols: 128, rows: 128 };
    window.sim.start('generator-test');
    return naturalRocks.filter(r => r.oreSpawner === 'iron').length;
  });
  const before = await spawners();
  await page.evaluate(() => { document.getElementById('main-menu').style.display = ''; showMenuScreen('endless'); document.getElementById('endless-world-preview').click(); }); // (the menu is hidden while a game runs)
  const iron = page.locator('#generator-fields input[data-key="ironSpawners"].gen-value');
  await iron.fill('0'); await iron.dispatchEvent('change');
  expect(await page.evaluate(() => GAME_CONFIG.map.ironSpawners)).toBe(0);
  expect(before).toBeGreaterThan(0);
  expect(await spawners()).toBe(0);
  await page.evaluate(() => document.getElementById('preset-standard').click());
  expect(await page.evaluate(() => ({
    iron: GAME_CONFIG.map.ironSpawners,
    coal: GAME_CONFIG.map.coalSpawners
  }))).toEqual({ iron: 30, coal: 30 });
});

test('seed WTVM-29UA generates reachable ore outside the town hall buffer', async ({ page }) => {
  const errors = await openGame(page);
  const result = await page.evaluate(() => {
    mapSettings = { cols: 128, rows: 128 };
    window.sim.start('WTVM-29UA');
    const reach = getSettlerReach({ x: townHall.x, y: townHall.y });
    const ores = [...ironOres, ...coalOres];
    return {
      iron: ironOres.some(ore => getReachDistanceToResource(reach, ore) < Infinity),
      coal: coalOres.some(ore => getReachDistanceToResource(reach, ore) < Infinity),
      oreInBuffer: ores.some(ore => isWithinTownHallResourceBuffer(ore.x, ore.y)),
      spawnerInBuffer: naturalRocks.some(rock => rock.oreSpawner &&
        isWithinTownHallResourceBuffer(rock.x, rock.y))
    };
  });
  expect(result).toEqual({ iron: true, coal: true, oreInBuffer: false, spawnerInBuffer: false });
  expect(errors).toEqual([]);
});

test('ore respawn skips wave tent and grave construction sites', async ({ page }) => {
  await openGame(page);
  const canRespawnAtSite = await page.evaluate(() => {
    window.sim.start('ore-a');
    const spawner = getOreSpawners('iron')[0];
    const spot = getOreSpotsAround(spawner, getOreSpawnerRadius())[0];
    game.enemyTentBlueprints.push({ x: spot.x, y: spot.y });
    return getOreSpotsAround(spawner, getOreSpawnerRadius()).some(p => p.x === spot.x && p.y === spot.y);
  });
  expect(canRespawnAtSite).toBe(false);
});

test('old saved ore settings migrate to the current percentage scale', async ({ page }) => {
  await openGame(page);
  await page.click('#endless-world-preview');
  const densities = await page.evaluate(async () => {
    const { applyMapSettings, STANDARD_CONTINENT_SETTINGS } = await import('/js/modes/endless/endless.generator.js');
    applyMapSettings({
      ironSpawners: { min: 1, max: 2 },
      coalSpawners: { min: 3, max: 5 }
    });
    const oldRanges = { iron: GAME_CONFIG.map.ironSpawners, coal: GAME_CONFIG.map.coalSpawners };
    applyMapSettings({
      oreDensityVersion: 1,
      map: { ironSpawners: 100, coalSpawners: 50 },
      continent: STANDARD_CONTINENT_SETTINGS
    });
    const oldPercentages = { iron: GAME_CONFIG.map.ironSpawners, coal: GAME_CONFIG.map.coalSpawners };
    applyMapSettings({
      oreDensityVersion: 2,
      map: { ironSpawners: 100, coalSpawners: 50 },
      continent: STANDARD_CONTINENT_SETTINGS
    });
    const previousPercentages = { iron: GAME_CONFIG.map.ironSpawners, coal: GAME_CONFIG.map.coalSpawners };
    applyMapSettings({
      oreDensityVersion: 3,
      map: { ironSpawners: 100, coalSpawners: 50 },
      continent: STANDARD_CONTINENT_SETTINGS
    });
    return {
      oldRanges,
      oldPercentages,
      previousPercentages,
      currentPercentages: { iron: GAME_CONFIG.map.ironSpawners, coal: GAME_CONFIG.map.coalSpawners }
    };
  });
  expect(densities).toEqual({
    oldRanges: { iron: 12, coal: 32 },
    oldPercentages: { iron: 14, coal: 7 },
    previousPercentages: { iron: 44, coal: 22 },
    currentPercentages: { iron: 100, coal: 50 }
  });
  await page.evaluate(() => document.getElementById('preset-standard').click());
});

test('own presets are saved on the device, loaded and deleted (#20)', async ({ page }) => {
  await openGame(page);
  await page.click('#endless-world-preview');
  const ore = page.locator('#generator-fields input[data-key="orePerSpawner"]');
  await ore.nth(1).fill('9'); await ore.nth(1).dispatchEvent('change');
  await page.click('#preset-save'); // (a name asked, the next free "Preset N" to begin with; Save again keeps it)
  await expect(page.locator('#preset-name')).toHaveValue('Пресет 1');
  await expect(page.locator('#preset-pick')).toBeHidden();
  await page.click('#preset-save');
  await expect(page.locator('#preset-list [data-preset="Пресет 1"]')).toHaveCount(1);
  await expect(page.locator('#preset-pick')).toHaveText('Пресет 1');
  await page.reload();
  await page.evaluate(() => showMenuScreen('endless'));
  await page.click('#endless-world-preview');
  expect(await page.evaluate(() => GAME_CONFIG.map.orePerSpawner.max)).toBe(9); // the generator settings are remembered too
  await expect(page.locator('#preset-menu')).toBeHidden(); // (the list drops from the chosen one's name)
  await page.click('#preset-pick');
  await page.click('#preset-standard');
  await expect(page.locator('#preset-menu')).toBeHidden();
  expect(await page.evaluate(() => GAME_CONFIG.map.orePerSpawner.max)).toBe(6);
  await page.click('#preset-pick');
  await page.click('#preset-list [data-preset="Пресет 1"]');
  expect(await page.evaluate(() => GAME_CONFIG.map.orePerSpawner.max)).toBe(9);
  await page.click('#preset-pick');
  await page.click('#preset-list [data-delete-preset="Пресет 1"]');
  await page.click('#preset-list [data-confirm-delete="Пресет 1"]'); // asks first (#143)
  await expect(page.locator('#preset-list [data-preset]')).toHaveCount(0);
});

test('the generator identifies its active preset and keeps a typed number within its limits', async ({ page }) => {
  await openGame(page);
  await page.evaluate(() => {
    localStorage.removeItem('generator-settings');
    localStorage.removeItem('map-presets');
  });
  await page.reload();
  await page.evaluate(() => showMenuScreen('endless')); // (the generator's button is on Endless's screen)
  await page.click('#endless-world-preview');

  await expect(page.locator('[data-screen="generator"] h1')).toHaveText('Генератор карт');
  await expect(page.locator('#preset-standard')).toHaveClass(/active/);
  await expect(page.locator('#preset-pick')).toHaveText('Стандарт');
  await expect(page.locator('#preset-save')).toBeDisabled();
  await expect(page.locator('#preset-list [data-preset]')).toHaveCount(0);
  await page.locator('[data-continent-shape-options="generator-continent-shape"] [data-shape="lake"]').click();
  await expect(page.locator('#generator-continent-shape')).toHaveValue('lake');
  await expect(page.locator('#preset-standard')).toHaveClass(/active/);
  await expect(page.locator('#preset-pick')).toHaveText('Стандарт');
  await expect(page.locator('#preset-save')).toBeDisabled();
  await page.click('#preset-pick');
  await page.click('#preset-standard');
  await expect(page.locator('#generator-continent-shape')).toHaveValue('lake');
  const startCoast = page.locator('#generator-fields [data-card="land"] input[type="number"]:not(.gen-value)');
  await startCoast.fill('1000'); // (past its top: set to it)
  await startCoast.dispatchEvent('change');
  expect(await page.evaluate(() => GAME_CONFIG.continent.startCoast)).toBe(200);
  await startCoast.fill('100');
  await startCoast.dispatchEvent('change');
  expect(await page.evaluate(() => GAME_CONFIG.continent.startCoast)).toBe(100);

  const margin = page.locator('#generator-fields [data-card="land"] input[type="range"]').first();
  await margin.fill('25');
  await margin.dispatchEvent('change');
  const biomeTotalBefore = await page.evaluate(() => {
    const total = ['mountains', 'desert', 'savanna', 'forest', 'lakes']
      .reduce((sum, key) => sum + GAME_CONFIG.continent[key], 0);
    return total + Math.max(0, 1 - total);
  });
  await page.locator('#generator-fields [data-card="biomes"] input[type="range"]').nth(4).evaluate(input => {
    input.value = '80';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  const editedShares = await page.evaluate(() => [GAME_CONFIG.continent.margin, GAME_CONFIG.continent.mountains]);
  expect(editedShares[0]).toBe(0.25);
  expect(editedShares[1]).toBeCloseTo(biomeTotalBefore * 0.8, 8);
  await expect(page.locator('#preset-save')).toBeEnabled();
  await expect(page.locator('#preset-pick')).toHaveText('Свои');

  await page.click('#preset-save'); await page.click('#preset-save'); // (the name asked, then kept as it is)
  await expect(page.locator('#preset-list [data-preset="Пресет 1"]')).toHaveClass(/active/);
  await expect(page.locator('#preset-save')).toBeDisabled();

  // changed again and saved: a second preset, the first kept as it was
  await startCoast.fill('120');
  await startCoast.dispatchEvent('change');
  await expect(page.locator('#preset-save')).toBeEnabled();
  await page.click('#preset-save'); await page.click('#preset-save'); // (the name asked, then kept as it is)
  expect(await page.evaluate(() => [loadPresets()['Пресет 1'].continent.startCoast, loadPresets()['Пресет 2'].continent.startCoast])).toEqual([100, 120]);
  await expect(page.locator('#preset-list [data-preset="Пресет 2"]')).toHaveClass(/active/);

  await page.click('#preset-pick');
  await page.click('#preset-standard');
  await expect(page.locator('#preset-standard')).toHaveClass(/active/);
});

test('the editor shares Endless\' seed and opens generator settings from the preview: Back goes back to the editor; a custom Endless map is at least 128 (#326, 27.10, 18, 19)', async ({ page }) => {
  await openGame(page);
  await page.evaluate(() => showMenuScreen('home'));
  await page.click('#mode-editor');
  await page.click('[data-screen="editor"] [data-world-preview]');
  await expect(page.locator('[data-screen="generator"]')).toBeVisible();
  await expect(page.locator('[data-screen="generator"] h1')).toHaveText('Генератор карт');
  await expect(page.locator('#generator-fields [data-card="biomes"] input[type="range"]')).toHaveCount(6);
  await expect(page.locator('#generator-fields [data-card="biomes"] .generator-field > span').first()).toHaveText('Луга');
  await page.click('[data-screen="generator"] [data-back-to]');
  await expect(page.locator('[data-screen="editor"]')).toBeVisible();
  const modeSeeds = await page.evaluate(() => {
    document.getElementById('seed-input').value = 'editor-only-seed';
    showMenuScreen('home');
    showMenuScreen('endless');
    const endless = document.getElementById('seed-input').value;
    showMenuScreen('editor');
    return { endless, editor: document.getElementById('seed-input').value };
  });
  expect(modeSeeds).toEqual({ endless: 'editor-only-seed', editor: 'editor-only-seed' });
  await expect(page.locator('[data-screen="editor"] #seed-settings')).toBeVisible();
  await expect(page.locator('#editor-seed-input')).toHaveCount(0);
  const make = async seed => {
    await page.evaluate(seed => {
      document.getElementById('seed-input').value = seed;
      document.querySelector('[data-editor-size="128"]').click();
      newEditorMap(true);
    }, seed);
    await page.waitForFunction(() => game.loading);
    await page.waitForFunction(() => !game.loading);
    const shape = await page.evaluate(() => [naturalRocks, trees, waterTiles]
      .map(list => list.map(({ x, y }) => `${x},${y}`).join(';')).join('|'));
    await page.evaluate(() => { leaveEditor(); showMenuScreen('editor'); });
    return shape;
  };
  const a = await make('editor-a'), again = await make('editor-a'), b = await make('editor-b');
  expect(again).toBe(a);
  expect(b).not.toBe(a);
  // the reroll gives a new one
  const seeds = await page.evaluate(() => { const before = document.getElementById('seed-input').value; document.getElementById('seed-reroll').click(); return [before, document.getElementById('seed-input').value]; });
  expect(seeds[1]).not.toBe(seeds[0]);
  // Endless's own size: from 128
  const custom = await page.evaluate(() => { const c = document.getElementById('map-cols'); c.value = '40'; applyCustomMap(); return [c.min, mapSettings.cols]; });
  expect(custom).toEqual(['96', 96]);
});

test('editor and Endless generate the same seeded terrain and starting boars', async ({ page }) => {
  await openGame(page);
  const result = await page.evaluate(() => {
    const make = (mode, size) => {
      game.gameMode = mode;
      game.mapSettings = { cols: size, rows: size };
      game.customMap = null;
      game.ruinCount = 0;
      game.editorRuinCount = 0;
      window.sim.start('editor-endless-map-parity');
      const lists = [naturalRocks, waterTiles, desertTiles, savannaTiles, trees, cacti, boulders, ironOres, coalOres, berryBushes, grassList, sticks, pebbles, boars];
      return { lists: lists.map(list => list.map(o => ({ ...o }))), rng: game.worldSeed.getState() };
    };
    return [40, 128].map(size => {
      const editorMap = make('editor', size);
      const endlessMap = make('endless', size);
      return {
        size, sameMap: JSON.stringify(editorMap) === JSON.stringify(endlessMap),
        startingBoars: endlessMap.lists.at(-1).filter(boar => boar.inBase).length
      };
    });
  });
  expect(result.map(r => r.size)).toEqual([40, 128]);
  expect(result.every(r => r.sameMap)).toBe(true);
  expect(result[0].startingBoars).toBe(await page.evaluate(() => startingBoarCount()));
  expect(result[1].startingBoars).toBe(await page.evaluate(() => startingBoarCount()));
});

test('editor and Endless place seeded ruins and enemy camps at the same sites', async ({ page }) => {
  await openGame(page);
  const result = await page.evaluate(async () => {
    const { placeEditorOutposts, createEnemyCamps } = await import('/js/modes/endless/endless.raid.js');
    const positions = list => list.map(point => [Math.floor(point.x / TILE_SIZE), Math.floor(point.y / TILE_SIZE)])
      .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const generate = mode => {
      game.gameMode = mode;
      game.customMap = null;
      game.mapSettings = { cols: 128, rows: 128 };
      game.ruinCount = 4;
      game.editorRuinCount = 4;
      game.enemyCampCount = 2;
      window.sim.start('editor-endless-ruin-parity');
      if (mode === 'editor') {
        game.settlers = [];
        placeEditorOutposts(2);
        return { ruins: positions(game.editorRuins), camps: positions(game.editorOutposts) };
      }
      createEnemyCamps(2);
      return {
        ruins: positions(game.enemies.filter(enemy => enemy.ancientStoneGolem).map(enemy => enemy.golemHome)),
        camps: positions(game.enemyCamps)
      };
    };
    return { editor: generate('editor'), endless: generate('endless') };
  });
  expect(result.endless.ruins).toEqual(result.editor.ruins);
  expect(result.endless.camps).toEqual(result.editor.camps);
});

test('an Endless respawn restores the seeded boar count inside the player territory', async ({ page }) => {
  await openGame(page);
  const result = await page.evaluate(() => {
    game.gameMode = 'endless';
    game.mapSettings = { cols: 128, rows: 128 };
    window.sim.start('territory-boar-respawn');
    const target = startingBoarCount();
    game.boars = game.boars.filter(boar => !inTerritory(boar.x, boar.y));
    for (let i = 0; i < target; i++) {
      game.boarRespawnTimer = 0;
      tickBoarRespawn(1 / 60);
    }
    const local = game.boars.filter(boar => !boar.isCarcass && inTerritory(boar.x, boar.y));
    return { target, count: local.length, marked: local.every(boar => boar.inBase) };
  });
  expect(result.count).toBe(result.target);
  expect(result.marked).toBe(true);
  expect(result.target).toBeGreaterThanOrEqual(3);
  expect(result.target).toBeLessThanOrEqual(5);
});

test('territory boar respawns stay local after more than ten regrowths', async ({ page }) => {
  await openGame(page);
  const result = await page.evaluate(() => {
    game.gameMode = 'endless';
    game.mapSettings = { cols: 128, rows: 128 };
    window.sim.start('territory-boar-regrowth-limit');
    const respawns = [];
    for (let i = 0; i < 12; i++) {
      game.boars = [];
      game.boarRespawnTimer = 0;
      tickBoarRespawn(1 / 60);
      respawns.push(game.boars[0] && {
        inTerritory: inTerritory(game.boars[0].x, game.boars[0].y),
        marked: game.boars[0].inBase
      });
    }
    return {
      respawns: respawns.length,
      allInTerritory: respawns.every(boar => boar?.inTerritory),
      allMarked: respawns.every(boar => boar?.marked)
    };
  });
  expect(result).toEqual({ respawns: 12, allInTerritory: true, allMarked: true });
});

test('disabling guaranteed start boars stops targeted territory respawns', async ({ page }) => {
  await openGame(page);
  const result = await page.evaluate(async () => {
    const { BOAR_LIMIT } = await import('/js/engine/world/index.js');
    game.gameMode = 'endless';
    game.mapSettings = { cols: 128, rows: 128 };
    window.sim.start('territory-boar-respawn-disabled');
    GAME_CONFIG.continent.guaranteedStartBoars = false;
    game.boars = Array.from({ length: BOAR_LIMIT }, (_, index) => ({
      x: (index + 2) * TILE_SIZE + 15, y: 2 * TILE_SIZE + 15, hp: 1, maxHp: 1
    }));
    game.territoryBoarRespawnsPending = 2;
    game.boarRespawnTimer = 0;
    tickBoarRespawn(1 / 60);
    return {
      local: game.boars.filter(boar => inTerritory(boar.x, boar.y)).length,
      count: game.boars.length,
      pending: game.territoryBoarRespawnsPending
    };
  });
  expect(result).toEqual({ local: 0, count: 5, pending: 0 });
});

test('a boar killed outside the territory respawns anywhere on the map without the starting-count cap', async ({ page }) => {
  await openGame(page);
  const result = await page.evaluate(() => {
    game.gameMode = 'endless';
    game.mapSettings = { cols: 128, rows: 128 };
    window.sim.start('outside-boar-respawn-in-territory');
    const target = startingBoarCount();
    game.boars = game.boars.filter(boar => !boar.isCarcass && inTerritory(boar.x, boar.y));
    while (game.boars.length < target) {
      game.boarRespawnTimer = 0;
      tickBoarRespawn(1 / 60);
    }
    const outside = { x: 3 * TILE_SIZE + 15, y: 3 * TILE_SIZE + 15, hp: 1, maxHp: 1 };
    if (inTerritory(outside.x, outside.y)) return { outsideIsOutside: false };
    game.boars.push(outside);
    woundBoar(outside, 2, null, outside.x - 1, outside.y);
    game.boarRespawnTimer = 0;
    tickBoarRespawn(1 / 60);
    return {
      outsideIsOutside: true,
      localCount: game.boars.filter(boar => !boar.isCarcass && inTerritory(boar.x, boar.y)).length,
      livingCount: game.boars.filter(boar => !boar.isCarcass).length,
      pending: game.territoryBoarRespawnsPending
    };
  });
  const startingCount = await page.evaluate(() => startingBoarCount());
  expect(result.outsideIsOutside).toBe(true);
  expect(result.livingCount).toBe(startingCount + 1);
  expect(result.localCount).toBeGreaterThanOrEqual(startingCount);
  expect(result.pending).toBe(0);
});

test('all initially placed regrowing resources in the start zone are zone-bound', async ({ page }) => {
  await openGame(page);
  const result = await page.evaluate(() => {
    game.gameMode = 'endless';
    game.mapSettings = { cols: 128, rows: 128 };
    window.sim.start('zone-bound-resources');
    const hall = getGridPos(townHall.x, townHall.y), half = GAME_CONFIG.territory.startTiles / 2;
    const inStart = resource => {
      const tile = getGridPos(resource.x, resource.y);
      return tile.gx >= Math.ceil(hall.gx - half) && tile.gx < hall.gx + half &&
        tile.gy >= Math.ceil(hall.gy - half) && tile.gy < hall.gy + half;
    };
    const candidates = Object.entries(GAME_CONFIG.mapResources)
      .filter(([, def]) => def.regrow && def.regrow !== 'spawner')
      .flatMap(([, def]) => (game[def.list] || []).filter(resource => !resource.isGrowing && inStart(resource)));
    return {
      candidates: candidates.length,
      bound: candidates.filter(resource => resource.zoneBound).length,
      oresBound: [...ironOres, ...coalOres].some(resource => resource.zoneBound)
    };
  });
  expect(result.candidates).toBeGreaterThan(0);
  expect(result.bound).toBe(result.candidates);
  expect(result.oresBound).toBe(false);
});

test('resources placed by hand in an editor map receive the same zone-bound assignment', async ({ page }) => {
  await openGame(page);
  const result = await page.evaluate(() => {
    game.gameMode = 'endless';
    game.mapSettings = { cols: 128, rows: 128 };
    game.customMap = {
      name: 'hand-placed-zone-resources', cols: 128, rows: 128,
      hall: [64 * TILE_SIZE + 15, 64 * TILE_SIZE + 15],
      resources: { berry_bush: [[50, 50], [51, 50], [52, 50], [53, 50]] },
      spawners: [], boars: [], buildings: [], outposts: []
    };
    window.sim.start('hand-placed-zone-resources');
    return {
      count: berryBushes.length,
      bound: berryBushes.filter(resource => resource.zoneBound).length,
      positions: berryBushes.filter(resource => resource.zoneBound)
        .map(resource => `${Math.floor(resource.x / TILE_SIZE)},${Math.floor(resource.y / TILE_SIZE)}`)
    };
  });
  expect(result.count).toBe(4);
  expect(result.bound).toBe(4);
  expect(result.positions.every(position => ['50,50', '51,50', '52,50', '53,50'].includes(position))).toBe(true);
});

test('boars placed in the editor start zone are bound to the player territory', async ({ page }) => {
  await openGame(page);
  const result = await page.evaluate(() => {
    game.gameMode = 'endless';
    game.mapSettings = { cols: 128, rows: 128 };
    game.customMap = {
      name: 'hand-placed-zone-boars', cols: 128, rows: 128,
      hall: [64 * TILE_SIZE + 15, 64 * TILE_SIZE + 15],
      resources: {}, spawners: [], boars: [[63, 64], [20, 20]], buildings: [], outposts: []
    };
    window.sim.start('hand-placed-zone-boars');
    return game.boars.map(boar => ({
      position: `${Math.floor(boar.x / TILE_SIZE)},${Math.floor(boar.y / TILE_SIZE)}`,
      inBase: boar.inBase
    }));
  });
  expect(result).toEqual([
    { position: '63,64', inBase: true },
    { position: '20,20', inBase: undefined }
  ]);
});

test('a cactus keeps its coordinate-based orientation in sprite and direct drawing', async ({ page }) => {
  await openGame(page);
  const result = await page.evaluate(() => {
    const cactus = { x: 12345, y: 67890 };
    return {
      sprite: spriteVariantOf('cactus', cactus),
      direct: tileVariantHash(cactus.x, cactus.y) % 2
    };
  });
  expect(result.sprite).toBe(result.direct);
});

test('the continent\'s own settings: its fields, labelled; they shape a continent map; presets keep them (#326, 56)', async ({ page }) => {
  await openGame(page);
  await page.click('#endless-world-preview');
  const r = await page.evaluate(() => {
    const out = {};
    const all = [...document.querySelectorAll('#generator-fields .generator-field')];
    out.fields = all.length;
    out.labelled = all.every(f => f.querySelector('span').textContent && !/^gen\./.test(f.querySelector('span').textContent));
    out.biomes = document.querySelectorAll('#generator-fields h3').length;
    return out;
  });
  expect(r.labelled).toBe(true);
  expect(r.fields).toBeGreaterThan(30);
  // fewer mountains and no forest at all, changed by the fields: a continent made then has none of either
  const make = () => page.evaluate(() => {
    mapSettings = { cols: 128, rows: 128 };
    window.sim.start('generator-continent');
    return { rocks: naturalRocks.filter(r => !r.oreSpawner).length, trees: trees.length, forests: forests.length };
  });
  const before = await make();
  await page.evaluate(() => { document.getElementById('main-menu').style.display = ''; showMenuScreen('endless'); document.getElementById('endless-world-preview').click(); }); // (the menu is hidden while a game runs)
  const biomeSliders = page.locator('#generator-fields [data-card="biomes"] input[type="range"]');
  // (mountains and forest: their weights are redistributed while each slider is changed)
  await biomeSliders.nth(4).evaluate(input => {
    input.value = '0'; input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await biomeSliders.nth(1).evaluate(input => {
    input.value = '0'; input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  const after = await make();
  await page.evaluate(() => { document.getElementById('main-menu').style.display = ''; showMenuScreen('endless'); document.getElementById('endless-world-preview').click(); });
  expect(before.rocks).toBeGreaterThan(after.rocks);
  expect(before.forests).toBeGreaterThan(0);
  expect(after.forests).toBe(0);
  expect(after.trees).toBeLessThan(before.trees);
  // a preset keeps both kinds of settings, Standard puts the continent's back
  await page.click('#preset-save'); await page.click('#preset-save'); // (the name asked, then kept as it is)
  await page.evaluate(() => document.getElementById('preset-standard').click());
  expect(await page.evaluate(() => [GAME_CONFIG.continent.mountains, GAME_CONFIG.continent.forest])).toEqual([0.07, 0.3]);
  await page.click('#preset-pick');
  await page.click('#preset-list [data-preset="Пресет 1"]');
  expect(await page.evaluate(() => [GAME_CONFIG.continent.mountains, GAME_CONFIG.continent.forest])).toEqual([0, 0]);
  // Nature sliders are per-resource chances, not shares that must total 100%.
  const over = await page.evaluate(() => { const t = GAME_CONFIG.continent.grow.forest; const keys = Object.keys(t); return keys.length; });
  expect(over).toBeGreaterThan(3);
});

// (after 0.1.15, Lima) a preset gets the name typed for it; Esc or a tap elsewhere lets it be
test('a new preset is saved under the name typed for it', async ({ page }) => {
  await openGame(page);
  await page.click('#endless-world-preview');
  const ore = page.locator('#generator-fields input[data-key="orePerSpawner"]');
  await ore.nth(1).fill('7'); await ore.nth(1).dispatchEvent('change');
  await page.click('#preset-save');
  await page.keyboard.press('Escape');
  await expect(page.locator('#preset-name')).toBeHidden();
  await expect(page.locator('#generator-fields')).toBeVisible(); // (Esc left the name, not the screen)
  await page.click('#preset-save');
  await expect(page.locator('#preset-name')).toBeFocused();
  await page.keyboard.type('Острова');
  await page.keyboard.press('Enter');
  await expect(page.locator('#preset-name')).toBeHidden();
  await expect(page.locator('#preset-pick')).toHaveText('Острова');
  await expect(page.locator('#preset-list [data-preset="Острова"]')).toHaveCount(1);
  await expect(page.locator('#preset-save')).toBeDisabled();
});

test('Endless maps default to four ruins and keep the starting ruin inside the territory', async ({ page }) => {
  await openGame(page);
  const options = await page.evaluate(() => ({
    ruins: [...document.querySelectorAll('.ruin-count-option')].map(button => Number(button.dataset.ruinCount)),
    selected: Number(document.querySelector('.ruin-count-option.active')?.dataset.ruinCount),
    ruinLimit: GAME_CONFIG.ruins.maxCount,
    defaultRuinCount: GAME_CONFIG.ruins.defaultCount,
    campOptions: [...document.querySelectorAll('.camp-count-option')].map(button => Number(button.dataset.enemyCampCount))
  }));
  expect(options).toEqual({ ruins: [0, 1, 2, 3, 4, 5, 6], selected: 4, ruinLimit: 6, defaultRuinCount: 4, campOptions: [0, 1, 2, 3] });
  const reports = await page.evaluate(() => {
    const sizes = [40, 40, 40, 40, 40, 128];
    return sizes.map((size, i) => {
      game.gameMode = 'endless';
      game.ruinCount = GAME_CONFIG.ruins.defaultCount;
      mapSettings = { cols: size, rows: size };
      window.sim.start(`guaranteed-ruin-${size}-${i}`);
      const hall = getGridPos(townHall.x, townHall.y), half = GAME_CONFIG.territory.startTiles / 2;
      const groups = new Map();
      for (const wall of ruinWalls) {
        if (!groups.has(wall.ruinId)) groups.set(wall.ruinId, []);
        groups.get(wall.ruinId).push(wall);
      }
      const startingRuins = [...groups].filter(([id, walls]) => walls.every(wall => {
        const tile = getGridPos(wall.x, wall.y);
        return tile.gx >= Math.ceil(hall.gx - half) && tile.gx < hall.gx + half &&
          tile.gy >= Math.ceil(hall.gy - half) && tile.gy < hall.gy + half;
      }));
      const zone = {
        minX: Math.ceil(hall.gx - half), maxX: Math.ceil(hall.gx + half),
        minY: Math.ceil(hall.gy - half), maxY: Math.ceil(hall.gy + half)
      };
      const ruinsTouchingZone = [...groups].filter(([, walls]) => {
        const bounds = walls[0].ruinBounds;
        const x0 = bounds.x0 / TILE_SIZE, x1 = bounds.x1 / TILE_SIZE;
        const y0 = bounds.y0 / TILE_SIZE, y1 = bounds.y1 / TILE_SIZE;
        return x0 < zone.maxX && x1 > zone.minX && y0 < zone.maxY && y1 > zone.minY;
      });
      const zoneRuinsValid = ruinsTouchingZone.every(([id, walls]) => {
        const bounds = walls[0].ruinBounds;
        const x0 = bounds.x0 / TILE_SIZE, x1 = bounds.x1 / TILE_SIZE;
        const y0 = bounds.y0 / TILE_SIZE, y1 = bounds.y1 / TILE_SIZE;
        const fits = x0 >= zone.minX && x1 <= zone.maxX && y0 >= zone.minY && y1 <= zone.maxY;
        const atEdge = Math.min(x0 - zone.minX, y0 - zone.minY, zone.maxX - x1, zone.maxY - y1) <= 3;
        const objects = [...walls, ...naturalRocks.filter(rock => rock.ruinId === id),
          ...loot.filter(cache => cache.ruinId === id), ...enemies.filter(enemy => enemy.ruinId === id)];
        return fits && atEdge && objects.every(object => {
          const tile = getGridPos(object.x, object.y);
          return tile.gx >= zone.minX && tile.gx < zone.maxX && tile.gy >= zone.minY && tile.gy < zone.maxY;
        });
      });
      const startRuinId = startingRuins[0]?.[0];
      const startRuinObjects = startRuinId
        ? [...groups.get(startRuinId), ...naturalRocks.filter(rock => rock.ruinId === startRuinId),
          ...loot.filter(cache => cache.ruinId === startRuinId)]
        : [];
      const startBarriers = startRuinId
        ? [...groups.get(startRuinId), ...naturalRocks.filter(rock => rock.ruinId === startRuinId && rock.ruinWallReplacement)]
        : [];
      const territoryMinX = Math.ceil(hall.gx - half), territoryMaxX = Math.floor(hall.gx + half);
      const territoryMinY = Math.ceil(hall.gy - half), territoryMaxY = Math.floor(hall.gy + half);
      return {
        ruins: groups.size,
        startingRuins: startingRuins.length,
        ruinsTouchingZone: ruinsTouchingZone.length,
        zoneRuinsValid,
        startingRuinInsideZone: startRuinObjects.every(object => {
          const tile = getGridPos(object.x, object.y);
          return tile.gx >= territoryMinX && tile.gx < territoryMaxX &&
            tile.gy >= territoryMinY && tile.gy < territoryMaxY;
        }),
        startingRuinAtEdge: (() => {
          const tiles = startBarriers.map(object => getGridPos(object.x, object.y));
          if (!tiles.length) return false;
          const minX = Math.min(...tiles.map(tile => tile.gx)), maxX = Math.max(...tiles.map(tile => tile.gx));
          const minY = Math.min(...tiles.map(tile => tile.gy)), maxY = Math.max(...tiles.map(tile => tile.gy));
          return Math.min(minX - territoryMinX, territoryMaxX - 1 - maxX,
            minY - territoryMinY, territoryMaxY - 1 - maxY) <= 3;
        })(),
        wallCounts: [...groups].map(([id, walls]) => walls.length +
          naturalRocks.filter(rock => rock.ruinId === id && rock.ruinWallReplacement).length),
        caches: [...groups].map(([id]) => loot.filter(cache => cache.ruinId === id).length),
        rubble: [...groups].map(([id]) => naturalRocks.filter(rock => rock.ruinId === id && rock.ruinRubble).length),
        interiorRubble: [...groups].map(([id]) => naturalRocks.filter(rock => rock.ruinId === id && rock.ruinInteriorRubble).length),
        wallReplacements: [...groups].map(([id]) => naturalRocks.filter(rock => rock.ruinId === id && rock.ruinWallReplacement).length),
        mossyWalls: [...groups].flatMap(([, walls]) => walls.filter(wall => wall.ruinMossy)),
        mossyWallsYieldHerbs: [...groups].every(([, walls]) => walls.filter(wall => wall.ruinMossy)
          .every(wall => wall.yield.herbs > 0 && wall.yield.stone >= 4)),
        cacheRewardsValid: [...groups].every(([id]) => loot.filter(cache => cache.ruinId === id)
          .every(cache => {
            const values = Object.entries(cache.yield).filter(([resource]) => resource !== 'coins');
            const coins = cache.yield.coins;
            return Number.isInteger(coins) && coins >= GAME_CONFIG.ruins.loot.coins.min && coins <= GAME_CONFIG.ruins.loot.coins.max &&
              cache.items.length <= 1 && (cache.items.length > 0 || values.length > 0) &&
              cache.items.every(item => GAME_CONFIG.ruins.loot.ironEquipment.includes(item)) &&
              values.every(([resource, amount]) => GAME_CONFIG.ruins.loot.valuables.includes(resource) &&
                amount >= GAME_CONFIG.ruins.loot.valuableAmount.min && amount <= GAME_CONFIG.ruins.loot.valuableAmount.max);
          })),
        cacheOutcomes: [...groups].flatMap(([id]) => loot.filter(cache => cache.ruinId === id)
          .map(cache => ({ equipment: cache.items.length > 0, valuables: Object.keys(cache.yield).some(resource => resource !== 'coins') }))),
        cacheItemsValid: [...groups].every(([id]) => loot.filter(cache => cache.ruinId === id)
          .every(cache => cache.items.every(item =>
            ['tools:iron_axe', 'tools:iron_pickaxe', 'weapons:iron_sword', 'weapons:iron_spear',
              'weapons:crossbow', 'gear:shield', 'gear:helmet', 'gear:armor'].includes(item))))
      };
    });
  });
  expect(reports.every(report => report.ruins === options.defaultRuinCount)).toBe(true);
  expect(reports.every(report => report.startingRuins >= 1)).toBe(true);
  expect(reports.every(report => report.ruinsTouchingZone >= 1 && report.zoneRuinsValid)).toBe(true);
  expect(reports.every(report => report.startingRuinInsideZone && report.startingRuinAtEdge)).toBe(true);
  expect(new Set(reports.flatMap(report => report.wallCounts)).size).toBeGreaterThan(1);
  expect(reports.every(report => report.wallCounts.every(count => count >= 12 && count <= 32))).toBe(true);
  expect(reports.every(report => report.caches.every(count => count >= 1 && count <= 2))).toBe(true);
  expect(reports.every(report => report.rubble.every(count => count >= 1))).toBe(true);
  // Compact layouts can run out of floor tiles that keep the path to each chest clear.
  const interiorRubble = reports.flatMap(report => report.interiorRubble);
  expect(Math.max(...interiorRubble)).toBeGreaterThanOrEqual(2);
  expect(Math.max(...interiorRubble)).toBeLessThanOrEqual(4);
  expect(reports.some(report => report.wallReplacements.some(count => count > 0))).toBe(true);
  expect(reports.some(report => report.mossyWalls.length > 0)).toBe(true);
  expect(reports.every(report => report.mossyWallsYieldHerbs)).toBe(true);
  expect(reports.every(report => report.cacheRewardsValid)).toBe(true);
  expect(reports.every(report => report.cacheItemsValid)).toBe(true);
  const cacheOutcomes = reports.flatMap(report => report.cacheOutcomes);
  expect(cacheOutcomes.every(outcome => outcome.equipment || outcome.valuables)).toBe(true);
  expect(cacheOutcomes.some(outcome => outcome.equipment && !outcome.valuables)).toBe(true);
  expect(cacheOutcomes.some(outcome => !outcome.equipment && outcome.valuables)).toBe(true);
  expect(cacheOutcomes.some(outcome => outcome.equipment && outcome.valuables)).toBe(true);
  const coinlessCaches = await page.evaluate(() => {
    game.gameMode = 'endless';
    game.traderEnabled = false;
    game.ruinCount = GAME_CONFIG.ruins.defaultCount;
    mapSettings = { cols: 128, rows: 128 };
    window.sim.start('ruins-without-trader');
    const caches = loot.filter(cache => cache.ruinCache);
    return { hasCaches: caches.length > 0, noCoins: caches.every(cache => !Object.hasOwn(cache.yield, 'coins')) };
  });
  expect(coinlessCaches).toEqual({ hasCaches: true, noCoins: true });
});

test('editor ruin markers have their own limit and persist in saved maps', async ({ page }) => {
  await openGame(page);
  const result = await page.evaluate(async () => {
    const { EDITOR_TOOLS, applyEditorTool } = await import('/js/modes/editor/editor.tools.js');
    const { loadCustomMap, serializeMap } = await import('/js/modes/editor/editor.maps.js');
    const { applyMapSettings } = await import('/js/modes/endless/endless.generator.js');
    applyMapSettings({ ruins: { min: 0, max: 4, defaultCount: 4 } });
    game.gameMode = 'editor';
    game.editorRuins = [];
    game.editorOutposts = [];
    const ruin = EDITOR_TOOLS.find(tool => tool.id === 'ruin');
    for (let i = 0; i < GAME_CONFIG.ruins.maxCount + 1; i++) applyEditorTool(ruin, 8 + i, 8, false);
    game.editorOutposts = [{ x: 15 * TILE_SIZE + 15, y: 9 * TILE_SIZE + 15 },
      { x: 16 * TILE_SIZE + 15, y: 9 * TILE_SIZE + 15 },
      { x: 17 * TILE_SIZE + 15, y: 9 * TILE_SIZE + 15 }];
    const saved = serializeMap('Ruin markers');
    game.editorRuins = [];
    loadCustomMap(saved);
    return {
      markerCount: saved.ruins.length,
      restoredCount: game.editorRuins.length,
      independentOutpostCount: game.editorOutposts.length,
      markerTiles: game.editorRuins.map(marker => [Math.floor(marker.x / TILE_SIZE), Math.floor(marker.y / TILE_SIZE)])
    };
  });
  expect(result.markerCount).toBe(6);
  expect(result.restoredCount).toBe(6);
  expect(result.independentOutpostCount).toBe(3);
  expect(result.markerTiles).toEqual([[8, 8], [9, 8], [10, 8], [11, 8], [12, 8], [13, 8]]);
});

test('generated editor markers remain placeable after saving and loading in Endless', async ({ page }) => {
  await openGame(page);
  const result = await page.evaluate(async () => {
    const { createWorldSeed } = await import('/js/engine/world/rng.js');
    const { placeEditorRuins } = await import('/js/domains/world/world.generator.js');
    const { placeEditorOutposts, createEnemyCamps } = await import('/js/modes/endless/endless.raid.js');
    const { serializeMap, loadCustomMap } = await import('/js/modes/editor/editor.maps.js');
    game.gameMode = 'editor';
    game.customMap = null;
    game.mapSettings = { cols: 128, rows: 128 };
    game.editorRuinCount = 0;
    window.sim.start('editor-markers-roundtrip');
    game.worldSeed = createWorldSeed('editor-marker-placement');
    placeEditorRuins(4);
    placeEditorOutposts(2);
    const saved = serializeMap('Marker roundtrip');
    game.gameMode = 'endless';
    game.customMap = saved;
    loadCustomMap(saved);
    resetTileIndex();
    placeRuinsAt(game.editorRuins);
    createEnemyCamps(game.editorOutposts.length);
    return {
      ruinMarkers: saved.ruins.length,
      ruins: game.enemies.filter(enemy => enemy.ancientStoneGolem).length,
      campMarkers: saved.outposts.length,
      camps: game.enemyCamps.length
    };
  });
  expect(result.ruins).toBe(result.ruinMarkers);
  expect(result.camps).toBe(result.campMarkers);
});

test('editor-placed ruins inside the player zone must fit at its edge when loaded', async ({ page }) => {
  await openGame(page);
  const result = await page.evaluate(async () => {
    game.gameMode = 'editor';
    game.editorRuinCount = 0;
    mapSettings = { cols: 128, rows: 128 };
    window.sim.start('editor-ruin-zone-boundary');
    game.gameMode = 'endless';
    for (const list of ['waterTiles', 'buildings', 'blueprints', 'enemyTents', 'ironOres', 'coalOres',
      'naturalRocks', 'editorOutposts', 'boars', 'loot', 'corpses', 'settlers', 'enemies', 'enemyCamps']) {
      game[list] = [];
    }
    game.enemyCamp = null;
    resetTileIndex();
    const hall = getGridPos(townHall.x, townHall.y);
    const { placeRuinsAt } = await import('/js/domains/world/world.generator.js');
    placeRuinsAt([{ x: (hall.gx + 9) * TILE_SIZE + 15, y: (hall.gy + 9) * TILE_SIZE + 15 }]);
    return {
      walls: game.ruinWalls.length,
      caches: game.loot.filter(item => item.ruinCache).length,
      golems: game.enemies.filter(enemy => enemy.ancientStoneGolem).length
    };
  });
  expect(result).toEqual({ walls: 0, caches: 0, golems: 0 });
});

test('saved ruin markers try a layout that fits near the map edge', async ({ page }) => {
  await openGame(page);
  const result = await page.evaluate(async () => {
    const { createWorldSeed } = await import('/js/engine/world/rng.js');
    const { placeRuinsAt } = await import('/js/domains/world/world.generator.js');
    game.gameMode = 'endless';
    mapSettings = { cols: 128, rows: 128 };
    window.sim.start('saved-ruin-marker-edge');
    game.worldSeed = createWorldSeed('1');
    townHall.x = 64 * TILE_SIZE + 15;
    townHall.y = 64 * TILE_SIZE + 15;
    for (const list of ['waterTiles', 'buildings', 'blueprints', 'enemyTents', 'ironOres', 'coalOres',
      'naturalRocks', 'editorOutposts', 'boars', 'loot', 'corpses', 'settlers', 'enemies', 'enemyCamps',
      'trees', 'cacti', 'boulders', 'grassList', 'berryBushes', 'sticks', 'pebbles', 'logs', 'stumps']) {
      game[list] = [];
    }
    game.enemyCamp = null;
    game.ruinWalls = [];
    resetTileIndex();
    placeRuinsAt([{ x: 122 * TILE_SIZE + 15, y: 64 * TILE_SIZE + 15 }]);
    return {
      walls: game.ruinWalls.length,
      caches: game.loot.filter(item => item.ruinCache).length,
      golems: game.enemies.filter(enemy => enemy.ancientStoneGolem).length
    };
  });
  expect(result.walls).toBeGreaterThan(0);
  expect(result.caches).toBeGreaterThan(0);
  expect(result.golems).toBe(1);
});

test('outside ruins keep double chest loot after a building expands the player zone over them', async ({ page }) => {
  await openGame(page);
  const result = await page.evaluate(() => {
    game.gameMode = 'endless';
    game.ruinCount = 4;
    mapSettings = { cols: 128, rows: 128 };
    window.sim.start('outside-ruins-double-loot');
    game.enemies = [];
    game.enemyCamps = [];
    game.enemyCamp = null;
    const startingCache = loot.find(cache => cache.ruinCache && cache.ruinLootMultiplier === 1);
    const outsideCache = loot.find(cache => cache.ruinCache && cache.ruinLootMultiplier === 2);
    if (!startingCache || !outsideCache) throw new Error('Expected starting and outside ruin caches');
    const cacheTile = getGridPos(outsideCache.x, outsideCache.y);
    const buildingTile = [[-6, 0], [6, 0], [0, -6], [0, 6]]
      .map(([dx, dy]) => ({ gx: cacheTile.gx + dx, gy: cacheTile.gy + dy }))
      .find(tile => tile.gx >= 0 && tile.gy >= 0 && tile.gx < game.COLS && tile.gy < game.ROWS);
    game.buildings = [{
      x: buildingTile.gx * TILE_SIZE + 15,
      y: buildingTile.gy * TILE_SIZE + 15,
      type: 'warehouse',
      side: 'blue'
    }];
    const claimedByBuilding = inTerritory(outsideCache.x, outsideCache.y);
    const collect = (cache, id) => {
      cache.yield = { wood: 3, coins: 2 };
      cache.items = ['tools:iron_pickaxe'];
      const settler = window.sim.helpers.makeSettler(id, cache.x, cache.y);
      finishHarvest(settler, cache, 'loot');
      const carried = settler.carrying.items || [settler.carrying];
      return {
        wood: carried.find(item => item.type === 'wood')?.amount || 0,
        coins: carried.find(item => item.type === 'coins')?.amount || 0,
        tools: carried.find(item => item.type === 'armory:tools:iron_pickaxe')?.amount || 0
      };
    };
    return {
      claimedByBuilding,
      startingLoot: collect(startingCache, 9101),
      outsideLoot: collect(outsideCache, 9102),
      outsideMultiplier: outsideCache.ruinLootMultiplier
    };
  });
  expect(result).toEqual({
    claimedByBuilding: true,
    startingLoot: { wood: 3, coins: 2, tools: 1 },
    outsideLoot: { wood: 6, coins: 4, tools: 2 },
    outsideMultiplier: 2
  });
});

test('ruin walls need their own mark and their chests yield no food', async ({ page }) => {
  await openGame(page);
  const result = await page.evaluate(() => {
    game.gameMode = 'endless';
    mapSettings = { cols: 40, rows: 40 };
    window.sim.start('ruin-entry-gathering');
    game.enemies = [];
    const cache = loot.find(item => item.ruinCache);
    const walls = ruinWalls.filter(wall => wall.ruinId === cache.ruinId);
    const entrance = walls.find(wall => wall.ruinEntrance);
    window.sim.helpers.clearResources();
    ruinWalls = walls;
    loot = [cache];
    cache.priority = 1;
    const contents = Object.keys(cache.yield);
    const noFood = contents.every(id => !GAME_CONFIG.foodKinds[id]);
    const hasReward = contents.length > 0 || cache.items.length > 0;
    cache.yield = { wood: 2, leather: 2, torches: 1, wheatSeeds: 2, coins: 3 };
    cache.items = ['tools:iron_pickaxe'];
    const deliveredKinds = Object.keys(cache.yield).filter(id => id !== 'coins');
    const stockBefore = Object.fromEntries(deliveredKinds.map(id => [id, stock[id] || 0]));
    const coinsBefore = game.coins;
    const armoryBefore = game.armory['tools:iron_pickaxe'] || 0;
    const worker = window.sim.helpers.makeSettler(9001, entrance.x, entrance.y + TILE_SIZE);
    worker.tool = 'pickaxe';
    settlers = [worker];
    resetTileIndex();
    invalidateAllPaths();
    window.sim.run(5);
    const stayedClosedWithoutWallMark = ruinWalls.includes(entrance);
    entrance.priority = 1;
    window.sim.run(45);
    return {
      stayedClosedWithoutWallMark,
      entranceBroken: !ruinWalls.includes(entrance),
      cacheCollected: !loot.includes(cache),
      contents,
      noFood,
      hasReward,
      contentsDelivered: deliveredKinds.every(id => stock[id] > stockBefore[id]),
      coinsDelivered: game.coins === coinsBefore + 3,
      itemDelivered: game.armory['tools:iron_pickaxe'] > armoryBefore
    };
  });
  expect(result.stayedClosedWithoutWallMark).toBe(true);
  expect(result.entranceBroken).toBe(true);
  expect(result.cacheCollected).toBe(true);
  expect(result.noFood).toBe(true);
  expect(result.hasReward).toBe(true);
  expect(result.contentsDelivered).toBe(true);
  expect(result.coinsDelivered).toBe(true);
  expect(result.itemDelivered).toBe(true);
});

test('breaking a ruin wall refreshes its cached wall art', async ({ page }) => {
  await openGame(page);
  const result = await page.evaluate(async () => {
    mapSettings = { cols: 40, rows: 40 };
    window.sim.start('ruin-wall-cache');
    game.gameMode = 'endless';
    game.gameStarted = true;
    game.enemies = [];
    const wall = game.ruinWalls[0];
    if (!wall) throw new Error('Expected generated ruin walls');
    camera.x = wall.x;
    camera.y = wall.y;
    setZoom(1);
    const { render } = await import('/js/app/render.js');
    const { chunkPaintTotals } = await import('/js/domains/world/index.js');
    for (let i = 0; i < 12; i++) render();
    const before = chunkPaintTotals().count;
    game.ruinWalls = game.ruinWalls.filter(item => item !== wall);
    resetTileIndex();
    render();
    return { before, after: chunkPaintTotals().count };
  });
  expect(result.after).toBeGreaterThan(result.before);
});

test('enemy camps avoid ruin walls and chests when choosing a location', async ({ page }) => {
  await openGame(page);
  const result = await page.evaluate(() => {
    game.gameMode = 'endless';
    mapSettings = { cols: 128, rows: 128 };
    window.sim.start('ruin-camp-clearance');
    createEnemyCamps(1);
    const camp = game.enemyCamps[0];
    if (!camp) return { campCreated: false, overlapsRuins: true };
    const centre = getGridPos(camp.x, camp.y), clearance = camp.radius + 1;
    const overlaps = [...ruinWalls, ...loot].some(object => {
      const tile = getGridPos(object.x, object.y);
      return Math.abs(tile.gx - centre.gx) <= clearance && Math.abs(tile.gy - centre.gy) <= clearance;
    });
    return { campCreated: true, overlapsRuins: overlaps };
  });
  expect(result.campCreated).toBe(true);
  expect(result.overlapsRuins).toBe(false);
});

test('fences and doors do not connect to rocks or ore', async ({ page }) => {
  await openGame(page);
  const masks = await page.evaluate(async () => {
    const { wallLinks } = await import('/js/domains/economy/building/building.draw.js');
    game.naturalRocks = [
      { x: 315, y: 285 },
      { x: 345, y: 315, oreSpawner: 'iron' }
    ];
    game.ironOres = [{ x: 315, y: 345 }];
    game.coalOres = [{ x: 285, y: 315 }];
    return ['wall_wood', 'wall_stone', 'door', 'iron_door'].map(type => {
      const piece = { type, x: 315, y: 315 };
      game.buildings = [piece];
      resetTileIndex();
      return wallLinks([piece]).links.get(piece);
    });
  });
  expect(masks).toEqual([0, 0, 0, 0]);
});

test('ruin walls yield extra stone and mine slightly faster than natural rock', async ({ page }) => {
  await openGame(page);
  const result = await page.evaluate(() => {
    const wall = GAME_CONFIG.mapResources.ruin_wall;
    const rock = GAME_CONFIG.mapResources.natural_rock;
    return {
      stone: wall.yield.stone,
      boulderStone: GAME_CONFIG.mapResources.boulder.yield.stone,
      wallSeconds: wall.hp / wall.work.drain.pickaxe,
      rockSeconds: rock.hp / rock.work.drain.pickaxe
    };
  });
  expect(result.stone).toBeGreaterThan(result.boulderStone);
  expect(result.wallSeconds).toBeLessThan(result.rockSeconds);
  expect(result.wallSeconds).toBeGreaterThan(result.rockSeconds * 0.75);
});
