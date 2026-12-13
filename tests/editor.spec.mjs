import { test, expect } from './helpers.mjs';
import { openGame, sim, iconText, started } from './helpers.mjs';

test('generated editor preview shows desert mountains as sandstone', async ({ page }) => {
  await openGame(page);
  await page.evaluate(() => showMenuScreen('home'));
  await page.click('#mode-editor');
  const generateOn = page.locator('[data-editor-generate="on"]');
  if (!await generateOn.evaluate(element => element.classList.contains('active'))) await generateOn.click();
  const preview = await page.evaluate(async () => {
    const { renderWorldPreviews } = await import('/js/modes/menu/menu.preview.js');
    renderWorldPreviews('DESERT-MOUNTAIN-PREVIEW', undefined, {
      desert: 1, mountains: 0.2, savanna: 0, forest: 0, lakes: 0
    });
    const canvas = document.querySelector('[data-screen="editor"] [data-world-preview]');
    const data = canvas.getContext('2d').getImageData(0, 0, 192, 192).data;
    let count = 0;
    for (let pixel = 0; pixel < data.length; pixel += 4) {
      const shade = data[pixel] / 179;
      if (Math.abs(data[pixel + 1] - 141 * shade) <= 2 &&
          Math.abs(data[pixel + 2] - 90 * shade) <= 2) count++;
    }
    return { kind: canvas.dataset.previewKind, sandstonePixels: count };
  });
  expect(preview.kind).toBe('generated-world');
  expect(preview.sandstonePixels).toBeGreaterThan(0);
});

test('saved editor map preview shows desert rocks as sandstone', async ({ page }) => {
  await openGame(page);
  const colors = await page.evaluate(async () => {
    const { renderSavedMapPreview } = await import('/js/modes/menu/menu.preview.js');
    const canvas = document.createElement('canvas');
    canvas.width = 192;
    canvas.height = 192;
    renderSavedMapPreview(canvas, {
      name: 'desert-rock-preview', cols: 2, rows: 1, sand: [[0, 0]],
      resources: { natural_rock: [[0, 0], [1, 0]] }
    });
    const sample = (x, y) => [...canvas.getContext('2d').getImageData(x, y, 1, 1).data].slice(0, 3);
    return [sample(50, 96), sample(142, 96)];
  });
  expect(colors).toEqual([[179, 141, 90], [181, 183, 169]]);
});

test('editor screens: new map, tools, save by name, open and delete saved maps (#37, #39)', async ({ page }) => {
  await openGame(page);
  await page.evaluate(() => { localStorage.removeItem('sovereign-will-maps'); showMenuScreen('home'); });

  test('editor restores a saved terrain selection in the combined Environment palette', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('sovereign-will-editor-choices', JSON.stringify({
      size: 128,
      category: 'terrain',
      tool: 'pan',
      toolByCategory: { terrain: 'water', nature: 'tree' }
    })));
    await openGame(page);
    await page.evaluate(() => showMenuScreen('home'));
    await page.locator('#mode-editor').click();
    await page.locator('#editor-new').click();
    await expect(page.locator('#loading-screen')).toBeHidden({ timeout: 30000 });
    await expect(page.locator('[data-editor-category="nature"]')).toHaveText('Окружение');
    await expect(page.locator('#editor-tools [data-tool="water"]')).toHaveClass(/active/);
  });
  await page.locator('#mode-editor').click();
  await page.locator('#editor-open-maps').click();
  await expect(page.locator('#map-manager-list')).toContainText('Сохранённых карт пока нет');
  await page.locator('[data-screen="maps"] [data-back]').click();
  await expect(page.locator('[data-screen="editor"]')).toBeVisible();
  await expect(page.locator('#editor-new')).toHaveText('Создать');
  await expect(page.locator('[data-editor-generate="on"]')).toHaveClass(/active/);
  await page.locator('[data-editor-size="128"]').click();
  await page.evaluate(() => newEditorMap(false));
  await expect(page.locator('#loading-screen')).toBeVisible();
  await expect(page.locator('#loading-screen')).toBeHidden({ timeout: 30000 });
  await expect(page.locator('[data-editor-category="nature"]')).toBeVisible(); // combined ground and nature palette
  await expect(page.locator('[data-editor-category]')).toHaveCount(2);
  await expect(page.locator('[data-editor-category="nature"]')).toHaveText('Окружение');
  await expect(page.locator('.dock-row[data-hud-mode="editor"] .dock-apart')).toHaveCount(0);
  await expect(page.locator('#editor-tools')).toHaveClass(/sheet-groups/);
  await expect(page.locator('#editor-tools .sheet-group > .panel-heading')).toHaveText(['Земля', 'Природа', 'Руда']);
  await expect(page.locator('[data-arg="tab-build"]')).toBeHidden();
  expect(await page.evaluate(() => getDayPhase())).toBe('morning');
  expect(await page.evaluate(() => getDarkness())).toBe(0);
  await expect(page.locator('#editor-hide-time-weather-options [data-hide-time-weather="on"]')).toHaveClass(/active/);
  const hasOceanBorder = () => page.evaluate(() => {
    const water = new Map(waterTiles.map(tile => [`${Math.floor(tile.x / TILE_SIZE)},${Math.floor(tile.y / TILE_SIZE)}`, tile]));
    for (let gx = 0; gx < COLS; gx++) {
      if (!water.get(`${gx},0`)?.isOcean || !water.get(`${gx},${ROWS - 1}`)?.isOcean) return false;
    }
    for (let gy = 1; gy < ROWS - 1; gy++) {
      if (!water.get(`0,${gy}`)?.isOcean || !water.get(`${COLS - 1},${gy}`)?.isOcean) return false;
    }
    return true;
  });
  expect(await hasOceanBorder()).toBe(true);
  await page.evaluate(() => {
    applyEditorTool(EDITOR_TOOLS.find(tool => tool.id === 'water'), 0, 0, true);
    clearEditorMap();
    clearEditorMap();
  });
  expect(await hasOceanBorder()).toBe(true);
  expect(await page.evaluate(() => ({
    count: beachTiles.length,
    oneTileWide: beachTiles.every(tile => {
      const gx = Math.floor(tile.x / TILE_SIZE), gy = Math.floor(tile.y / TILE_SIZE);
      return gx === 1 || gx === COLS - 2 || gy === 1 || gy === ROWS - 2;
    })
  }))).toEqual({ count: 2 * 128 + 2 * 128 - 12, oneTileWide: true });
  await page.evaluate(() => {
    applyEditorTool(EDITOR_TOOLS.find(tool => tool.id === 'cactus'), 1, 1, false);
    applyEditorTool(EDITOR_TOOLS.find(tool => tool.id === 'boar'), 2, 1, false);
    applyEditorTool(EDITOR_TOOLS.find(tool => tool.id === 'sand'), 3, 1, false);
    applyEditorTool(EDITOR_TOOLS.find(tool => tool.id === 'tree'), 4, 1, false);
    applyEditorTool(EDITOR_TOOLS.find(tool => tool.id === 'apple_tree'), 5, 1, false);
    applyEditorTool(EDITOR_TOOLS.find(tool => tool.id === 'tree'), 3, 1, false);
  });
  expect(await page.evaluate(() => ({
    cactus: cacti.some(tile => tile.x === TILE_SIZE + 15 && tile.y === TILE_SIZE + 15),
    cactusBeach: beachTiles.some(tile => tile.x === TILE_SIZE + 15 && tile.y === TILE_SIZE + 15),
    boar: boars.some(tile => tile.x === 2 * TILE_SIZE + 15 && tile.y === TILE_SIZE + 15),
    boarBeach: beachTiles.some(tile => tile.x === 2 * TILE_SIZE + 15 && tile.y === TILE_SIZE + 15),
    treesBecomePalms: [4, 5].every(gx => {
      const tree = trees.find(tile => tile.x === gx * TILE_SIZE + 15 && tile.y === TILE_SIZE + 15);
      return tree?.palm && !tree.apple;
    }),
    desertTreeBecomesPalm: (() => {
      const tree = trees.find(tile => tile.x === 3 * TILE_SIZE + 15 && tile.y === TILE_SIZE + 15);
      return tree?.palm && !tree.apple;
    })(),
    palmBeachPreserved: [4, 5].every(gx => beachTiles.some(tile => tile.x === gx * TILE_SIZE + 15 && tile.y === TILE_SIZE + 15)),
    sandReplacedBeach: desertTiles.some(tile => tile.x === 3 * TILE_SIZE + 15 && tile.y === TILE_SIZE + 15) &&
      !beachTiles.some(tile => tile.x === 3 * TILE_SIZE + 15 && tile.y === TILE_SIZE + 15)
  }))).toEqual({
    cactus: true, cactusBeach: true, boar: true, boarBeach: true,
    treesBecomePalms: true, desertTreeBecomesPalm: true, palmBeachPreserved: true, sandReplacedBeach: true
  });
  expect(await page.evaluate(() => {
    const sourceTool = EDITOR_TOOLS.find(tool => tool.id === 'iron_spawner');
    const mineTool = EDITOR_TOOLS.find(tool => tool.building === 'mine');
    applyEditorTool(sourceTool, 10, 10, false);
    applyEditorTool(mineTool, 10, 10, false);
    const retainedAfterPlacement = naturalRocks.some(tile => tile.x === 10 * TILE_SIZE + 15 && tile.y === 10 * TILE_SIZE + 15 && tile.oreSpawner === 'iron');
    applyEditorTool(mineTool, 10, 10, true);
    return {
      retainedAfterPlacement,
      retainedAfterMineRemoval: naturalRocks.some(tile => tile.x === 10 * TILE_SIZE + 15 && tile.y === 10 * TILE_SIZE + 15 && tile.oreSpawner === 'iron'),
      mineRemoved: !buildings.some(building => building.type === 'mine' && building.x === 10 * TILE_SIZE + 15 && building.y === 10 * TILE_SIZE + 15)
    };
  })).toEqual({ retainedAfterPlacement: true, retainedAfterMineRemoval: true, mineRemoved: true });
  expect(await page.evaluate(() => {
    const x = 20 * TILE_SIZE + 15, y = 20 * TILE_SIZE + 15;
    const grass = EDITOR_TOOLS.find(tool => tool.id === 'grass_ground');
    game.waterTiles = game.waterTiles.filter(tile => tile.x !== x || tile.y !== y);
    game.desertTiles = game.desertTiles.filter(tile => tile.x !== x || tile.y !== y);
    game.savannaTiles = game.savannaTiles.filter(tile => tile.x !== x || tile.y !== y);
    game.beachTiles = game.beachTiles.filter(tile => tile.x !== x || tile.y !== y);
    game.waterTiles.push({ x, y, isFishing: false });
    game.desertTiles.push({ x, y });
    game.savannaTiles.push({ x, y });
    game.beachTiles.push({ x, y });
    applyEditorTool(grass, 20, 20, false);
    return {
      water: game.waterTiles.some(tile => tile.x === x && tile.y === y),
      sand: game.desertTiles.some(tile => tile.x === x && tile.y === y),
      savanna: game.savannaTiles.some(tile => tile.x === x && tile.y === y),
      beach: game.beachTiles.some(tile => tile.x === x && tile.y === y)
    };
  })).toEqual({ water: false, sand: false, savanna: false, beach: false });
  await page.locator('[data-editor-category="nature"]').click(); // its sheet
  await expect(page.locator('#editor-panel')).toBeVisible();
  await expect.poll(() => iconText(page, '#editor-tools [data-tool="water"]')).toEqual(['[[water]] Вода']);
  await expect.poll(() => iconText(page, '#editor-tools [data-tool="savanna"]')).toEqual(['[[savanna]] Саванна']);
  await expect(page.locator('#editor-tools [data-tool="grass_ground"]')).toContainText('Луг');
  await expect(page.locator('#editor-tools [data-tool="grass_ground"] .ic-grass_ground')).toHaveCount(1);
  expect(await page.locator('#editor-tools [data-tool]').evaluateAll(buttons =>
    buttons.filter(button => button.closest('.sheet-group')?.querySelector('.panel-heading')?.textContent === 'Земля')
      .map(button => button.dataset.tool)))
    .toEqual(['water', 'rock', 'grass_ground', 'sand', 'savanna']);
  await expect(page.locator('#editor-tools [data-tool="water"]')).toHaveClass(/active/);
  await page.locator('#editor-tools [data-tool="water"]').click();
  await expect(page.locator('#editor-panel')).toBeVisible();
  await expect(page.locator('#editor-tools [data-tool="water"]')).toHaveClass(/active/);
  await page.locator('[data-editor-category="buildings"]').click();
  await expect(page.locator('#editor-tools [data-tool="town_hall"]')).toHaveClass(/active/);
  await expect(page.locator('#editor-tools [data-tool="wall_stone"]')).toContainText('Каменная стена');
  await expect(page.locator('#editor-tools [data-tool="ruin"] .ic-ruin_chest')).toHaveCount(1);

  // a tap on the map with the Water tool puts water there
  await page.locator('[data-editor-category="nature"]').click();
  await expect(page.locator('#editor-tools [data-tool="water"]')).toHaveClass(/active/);
  await page.locator('#editor-tools [data-tool="water"]').click();
  // where a tile 4 to the left of the town hall is on the screen
  const spot = await page.evaluate(() => {
    const rect = canvas.getBoundingClientRect();
    const x = townHall.x - 4 * TILE_SIZE + 15, y = townHall.y + 15;
    return { x: rect.left + ((x - camera.x) * getViewScale() + canvas.width / 2) * rect.width / canvas.width,
      y: rect.top + ((y - camera.y) * getViewScale() + canvas.height / 2) * rect.height / canvas.height };
  });
  await page.mouse.click(spot.x, spot.y);
  expect(await page.evaluate(() => waterTiles.filter(tile => !tile.isOcean).length)).toBe(1);

  await page.locator('[data-editor-category="nature"]').click();
  await page.locator('#editor-tools [data-tool="savanna"]').click();
  await page.locator('[data-editor-category="buildings"]').click();
  await page.locator('[data-editor-category="nature"]').click();
  await expect(page.locator('#editor-tools [data-tool="savanna"]')).toHaveClass(/active/);
  const savannaSpot = await page.evaluate(() => {
    const rect = canvas.getBoundingClientRect();
    const x = townHall.x + 12 * TILE_SIZE + 15, y = townHall.y + 12 * TILE_SIZE + 15;
    return { x: rect.left + ((x - camera.x) * getViewScale() + canvas.width / 2) * rect.width / canvas.width,
      y: rect.top + ((y - camera.y) * getViewScale() + canvas.height / 2) * rect.height / canvas.height };
  });
  await page.mouse.click(savannaSpot.x, savannaSpot.y);
  expect(await page.evaluate(() => savannaTiles.length)).toBe(1);

  await expect(page.locator('#editor-brush')).toBeVisible(); // (the brush: a slider at the side)
  await page.locator('[data-editor-category="nature"]').click();
  await page.locator('#editor-tools [data-tool="water"]').click();
  await page.locator('[data-editor-category="nature"]').click();
  await page.evaluate(() => { const b = document.getElementById('editor-brush-size'); b.value = '3'; b.dispatchEvent(new Event('input')); });
  const pond = await page.evaluate(() => {
    const rect = canvas.getBoundingClientRect();
    const x = townHall.x + 8 * TILE_SIZE + 15, y = townHall.y + 8 * TILE_SIZE + 15;
    return { x: rect.left + ((x - camera.x) * getViewScale() + canvas.width / 2) * rect.width / canvas.width,
      y: rect.top + ((y - camera.y) * getViewScale() + canvas.height / 2) * rect.height / canvas.height };
  });
  await page.mouse.click(pond.x, pond.y);
  expect(await page.evaluate(() => [waterTiles.filter(tile => !tile.isOcean).length, isWaterReachable(waterTiles.find(w => w.x === townHall.x + 8 * TILE_SIZE + 15 && w.y === townHall.y + 8 * TILE_SIZE + 15))])).toEqual([10, false]);
  await page.evaluate(() => { const b = document.getElementById('editor-brush-size'); b.value = '1'; b.dispatchEvent(new Event('input')); });

  // Fish traps only sit on reachable water, and placing/removing one leaves water in place
  await page.locator('[data-editor-category="buildings"]').click();
  await page.locator('#editor-tools [data-tool="fish_trap"]').click();
  const landSpot = await page.evaluate(() => {
    const rect = canvas.getBoundingClientRect();
    const x = townHall.x + 5 * TILE_SIZE + 15, y = townHall.y + 15;
    return { x: rect.left + ((x - camera.x) * getViewScale() + canvas.width / 2) * rect.width / canvas.width,
      y: rect.top + ((y - camera.y) * getViewScale() + canvas.height / 2) * rect.height / canvas.height };
  });
  await page.mouse.click(landSpot.x, landSpot.y);
  expect(await page.evaluate(() => buildings.filter(b => b.type === 'fish_trap').length)).toBe(0);
  await page.mouse.click(pond.x, pond.y);
  expect(await page.evaluate(() => buildings.filter(b => b.type === 'fish_trap').length)).toBe(0);
  expect(await page.evaluate(() => getDayPhase())).toBe('morning');
  expect(await page.evaluate(() => isWaterReachable(waterTiles.find(w => w.x === townHall.x - 4 * TILE_SIZE + 15 && w.y === townHall.y + 15)))).toBe(true);
  await page.mouse.click(spot.x, spot.y);
  expect(await page.evaluate(() => [waterTiles.filter(tile => !tile.isOcean).length, buildings.filter(b => b.type === 'fish_trap').length])).toEqual([10, 1]);
  await page.mouse.click(spot.x, spot.y);
  expect(await page.evaluate(() => [waterTiles.filter(tile => !tile.isOcean).length, buildings.filter(b => b.type === 'fish_trap').length])).toEqual([10, 0]);

  await page.locator('[data-dock="editor-map"]').click();
  const mapControls = await page.evaluate(() => ({
    hallButtonHeights: [...document.querySelectorAll('#editor-hall-faction .faction-option')]
      .map(button => button.getBoundingClientRect().height),
    standardButtonHeight: document.getElementById('editor-save').getBoundingClientRect().height,
    clearHeading: document.getElementById('editor-clear').parentElement.previousElementSibling.dataset.i18n,
    clearBackground: getComputedStyle(document.getElementById('editor-clear')).backgroundImage
  }));
  expect(mapControls.hallButtonHeights.length).toBeGreaterThan(0);
  expect(Math.max(...mapControls.hallButtonHeights)).toBeLessThanOrEqual(mapControls.standardButtonHeight + 2);
  expect(mapControls.clearHeading).toBe('editor.clearHeading');
  expect(mapControls.clearBackground).toContain('frame-red.webp');
  await page.locator('[data-editor-weather="fog"]').click();
  expect(await page.evaluate(() => getWeather().kind)).toBe('clear');
  await page.locator('[data-hide-time-weather="off"]').click();
  expect(await page.evaluate(() => getWeather().kind)).toBe('fog');
  await page.locator('[data-start-time="night"]').click();
  expect(await page.evaluate(() => getDayPhase())).toBe('night');
  expect(await page.evaluate(() => getWeather().kind)).toBe('fog');
  expect(await page.evaluate(() => getDarkness())).toBeGreaterThan(0);
  await page.locator('[data-hide-time-weather="on"]').click();
  expect(await page.evaluate(() => [getWeather().kind, getDarkness()])).toEqual(['clear', 0]);

  // the map sheet remains open for saving
  await page.locator('#editor-save').click();
  await expect.poll(() => iconText(page, '#toast-notification')).toEqual(['[[warn]] Сначала назовите карту']);
  await page.locator('#editor-name').fill('Озерцо');
  await page.locator('#editor-save').click();
  await expect.poll(() => iconText(page, '#toast-notification')).toEqual(['[[ok]] Карта сохранена: Озерцо']);

  await page.locator('#btn-pause-toggle').click(); // the Menu is the pause button at the top (#145)
  await page.locator('#exit-to-menu-button').click();
  await expect(page.locator('#main-menu')).toBeVisible();
  await page.locator('[data-screen="home"] #mode-editor').click(); // (My maps is on the editor's screen now)
  await page.locator('#editor-open-maps').click();
  await expect(page.locator('#map-manager-list [data-map="Озерцо"]')).toContainText('Озерцо');

  const mapName = page.locator('#map-manager-list [data-map-name]');
  await page.locator('#map-manager-list [data-rename-map]').click(); // (the name field shows in the tile's place)
  await mapName.fill('Пруд');
  await mapName.press('Tab');
  await expect(page.locator('#map-manager-list [data-map="Пруд"]')).toBeVisible();
  const downloadPromise = page.waitForEvent('download');
  await page.locator('#map-manager-list [data-export-map="Пруд"]').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('Пруд.json');
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  const mapFile = Buffer.concat(chunks);
  expect(JSON.parse(mapFile.toString()).format).toBe('sovereign-will-map');
  await page.locator('#map-import-file').setInputFiles({
    name: 'pond.json',
    mimeType: 'application/json',
    buffer: mapFile
  });
  await expect(page.locator('#map-manager-list [data-map]')).toHaveCount(2);
  await expect(page.locator('#map-manager-list [data-map="Пруд (2)"]')).toBeVisible();
  await page.locator('#map-manager-list [data-delete-map="Пруд (2)"]').click();
  await expect(page.locator('#map-manager-list [data-rename-map="Пруд (2)"]')).toBeHidden();
  await expect(page.locator('#map-manager-list [data-export-map="Пруд (2)"]')).toBeHidden();
  await page.locator('#map-manager-list [data-cancel-delete="Пруд (2)"]').click();
  await expect(page.locator('#map-manager-list [data-map="Пруд (2)"]')).toBeVisible();
  await expect(page.locator('#map-manager-list [data-rename-map="Пруд (2)"]')).toBeVisible();
  await expect(page.locator('#map-manager-list [data-export-map="Пруд (2)"]')).toBeVisible();
  await page.locator('#map-manager-list [data-delete-map="Пруд (2)"]').click();
  await page.locator('#map-manager-list [data-confirm-delete="Пруд (2)"]').click();
  await page.locator('#map-manager-list [data-rename-map]').click();
  await page.locator('#map-manager-list [data-map-name]').fill('Озерцо');
  await page.locator('#map-manager-list [data-map-name]').press('Tab');

  // open it again: the water is still there
  await page.locator('#map-manager-list [data-map="Озерцо"]').click();
  await expect(page.locator('#loading-screen')).toBeHidden({ timeout: 30000 });
  expect(await page.evaluate(() => [waterTiles.filter(tile => !tile.isOcean).length, savannaTiles.length, COLS])).toEqual([10, 1, 128]);
  expect(await page.evaluate(() => getDayPhase())).toBe('night');
  await page.locator('#btn-pause-toggle').click(); // the Menu is the pause button at the top (#145)
  await page.locator('#exit-to-menu-button').click();
  await expect(page.locator('[data-screen="home"]')).toBeVisible();
  await page.locator('#open-modes').click();

  // Endless: Custom map lists it, and hides the map size and generator
  await page.locator('#mode-endless').click();
  await expect(page.locator('#endless-open-maps')).toBeHidden();
  await page.locator('[data-map-source="custom"]').click();
  await expect(page.locator('#endless-open-maps')).toBeVisible();
  await expect(page.locator('#seed-input')).toBeDisabled();
  await expect(page.locator('#seed-reroll')).toBeDisabled();
  await page.locator('[data-map-source="random"]').click();
  await expect(page.locator('#seed-input')).toBeEnabled();
  await expect(page.locator('#seed-reroll')).toBeEnabled();
  await page.locator('[data-map-source="custom"]').click();
  await expect(page.locator('#seed-input')).toBeDisabled();
  await expect(page.locator('#seed-reroll')).toBeDisabled();
  await page.locator('#endless-open-maps').click();
  await expect(page.locator('#map-manager-list .save-tile-wrap.current [data-map="Озерцо"]')).toBeVisible();
  await expect(page.locator('#endless-world-preview')).toBeHidden();
  await page.locator('#map-manager-list [data-map="Озерцо"]').click();
  await expect(page.locator('[data-screen="endless"]')).toBeVisible();
  await expect(page.locator('#endless-open-maps')).toHaveText('Озерцо');
  await page.locator('#play-button').click();
  await started(page);
  expect(await page.evaluate(() => [COLS, waterTiles.filter(tile => !tile.isOcean).length, savannaTiles.length, gameMode])).toEqual([128, 10, 1, 'endless']);
  expect(await page.evaluate(() => [getWeather().kind, Number.isFinite(game.weather.left), getDarkness() > 0])).toEqual(['fog', true, true]);

  // delete it in the editor
  await page.evaluate(() => exitToMainMenu());
  await page.locator('[data-screen="home"] #mode-editor').click();
  // delete asks first: No keeps it, Yes deletes it (#143)
  await page.locator('#editor-open-maps').click();
  const exportHeight = await page.locator('#map-manager-list [data-export-map="Озерцо"]').evaluate(button => button.getBoundingClientRect().height);
  expect(exportHeight).toBeLessThan(60);
  await page.locator('#map-manager-list [data-delete-map="Озерцо"]').click();
  await expect(page.locator('#map-manager-list')).toContainText('Удалить «Озерцо · 128×128»?');
  await expect(page.locator('#map-manager-list [data-delete-map="Озерцо"]')).toBeHidden();
  await expect(page.locator('#map-manager-list [data-confirm-delete="Озерцо"]')).toHaveCount(1);
  await expect(page.locator('#map-manager-list [data-cancel-delete="Озерцо"]')).toHaveCount(1);
  await page.locator('#map-manager-list [data-cancel-delete="Озерцо"]').click();
  await expect(page.locator('#map-manager-list [data-map="Озерцо"]')).toBeVisible();
  await page.locator('#map-manager-list [data-delete-map="Озерцо"]').click();
  await page.locator('#map-manager-list [data-confirm-delete="Озерцо"]').click();
  await expect(page.locator('#map-manager-list')).toContainText('Сохранённых карт пока нет');
});

test('new editor maps place the selected camp and ruin markers', async ({ page }) => {
  await openGame(page);
  await page.locator('[data-screen="endless"] [data-back]').click();
  await page.locator('[data-screen="modes"] [data-back]').click();
  await page.locator('#mode-editor').click();
  const markerButtonStyles = await page.evaluate(() => {
    const style = selector => {
      const button = document.querySelector(selector);
      const computed = getComputedStyle(button);
      return [computed.paddingTop, computed.paddingBottom, computed.fontSize, computed.borderRadius, computed.fontWeight];
    };
    return [
      style('#enemy-camp-count .camp-count-option'),
      style('#editor-camp-count .editor-camp-count-option'),
      style('#ruin-count .ruin-count-option'),
      style('#editor-ruin-count .editor-ruin-count-option')
    ];
  });
  expect(markerButtonStyles[1]).toEqual(markerButtonStyles[0]);
  expect(markerButtonStyles[3]).toEqual(markerButtonStyles[2]);
  await expect(page.locator('#editor-camp-count')).toHaveClass(/segmented/);
  await expect(page.locator('#editor-camp-count .segment-thumb')).toHaveCount(1);
  await expect(page.locator('#editor-ruin-count')).toHaveClass(/segmented/);
  await expect(page.locator('#editor-ruin-count .segment-thumb')).toHaveCount(1);
  await page.locator('[data-editor-size="128"]').click();
  await page.locator('[data-editor-generate="off"]').click();
  await expect(page.locator('[data-editor-enemy-camp-count="0"]')).toHaveClass(/active/);
  await expect(page.locator('[data-editor-ruin-count="0"]')).toHaveClass(/active/);
  expect(await page.locator('.editor-camp-count-option').evaluateAll(options => options.every(option => option.disabled))).toBe(true);
  expect(await page.locator('.editor-ruin-count-option').evaluateAll(options => options.every(option => option.disabled))).toBe(true);
  await expect(page.locator('#seed-input')).toBeDisabled();
  await expect(page.locator('#seed-reroll')).toBeDisabled();
  await expect(page.locator('#editor-continent-shape')).toBeDisabled();
  expect(await page.locator('[data-continent-shape-options="editor-continent-shape"] button')
    .evaluateAll(options => options.every(option => option.disabled))).toBe(true);
  await expect(page.locator('[data-screen="editor"] [data-world-preview]')).toHaveAttribute('aria-disabled', 'true');
  const disabledMarkerStyles = await page.evaluate(() => {
    const endlessCamp = document.querySelector('#enemy-camp-count .camp-count-option');
    const endlessRuin = document.querySelector('#ruin-count .ruin-count-option');
    endlessCamp.disabled = true;
    endlessRuin.disabled = true;
    const style = selector => {
      const computed = getComputedStyle(document.querySelector(selector));
      return [computed.opacity, computed.cursor];
    };
    return [
      style('#enemy-camp-count .camp-count-option'),
      style('#editor-camp-count .editor-camp-count-option'),
      style('#ruin-count .ruin-count-option'),
      style('#editor-ruin-count .editor-ruin-count-option')
    ];
  });
  expect(disabledMarkerStyles[1]).toEqual(disabledMarkerStyles[0]);
  expect(disabledMarkerStyles[3]).toEqual(disabledMarkerStyles[2]);
  await page.locator('#editor-new').click();
  await expect(page.locator('#loading-screen')).toBeVisible();
  await expect(page.locator('#loading-screen')).toBeHidden({ timeout: 30000 });
  expect(await page.evaluate(() => [editorOutposts.length, editorRuins.length])).toEqual([0, 0]);

  await page.evaluate(() => { leaveEditor(); showMenuScreen('editor'); });
  await page.locator('[data-editor-generate="on"]').click();
  await expect(page.locator('#seed-input')).toBeEnabled();
  await expect(page.locator('#editor-continent-shape')).toBeEnabled();
  await expect(page.locator('[data-screen="editor"] [data-world-preview]')).toHaveAttribute('aria-disabled', 'false');
  await page.locator('[data-editor-enemy-camp-count="2"]').click();
  await page.locator('[data-editor-ruin-count="3"]').click();
  await page.locator('#editor-new').click();
  await expect(page.locator('#loading-screen')).toBeVisible();
  await expect(page.locator('#loading-screen')).toBeHidden({ timeout: 30000 });
  expect(await page.evaluate(() => [editorOutposts.length, editorRuins.length])).toEqual([2, 3]);
});

test('Endless locks the seed for a selected custom map only', async ({ page }) => {
  await openGame(page);
  await page.evaluate(() => {
    localStorage.setItem('sovereign-will-maps', JSON.stringify({
      'Seed test': {
        name: 'Seed test', cols: 128, rows: 128, hall: [1920, 1920],
        waterRuns: [], sandRuns: [], savannaRuns: [], beachRuns: [], resources: {},
        apples: [], spawners: [], boars: [], outposts: [], ruins: [], buildings: []
      }
    }));
    showMenuScreen('endless');
    setMapSource('custom');
  });
  await expect(page.locator('#seed-input')).toBeDisabled();
  await expect(page.locator('#seed-reroll')).toBeDisabled();
  await page.locator('[data-map-source="random"]').click();
  await expect(page.locator('#seed-input')).toBeEnabled();
  await expect(page.locator('#seed-reroll')).toBeEnabled();
});

test('saved maps have terrain previews and an empty editor previews grass', async ({ page }) => {
  await openGame(page);
  await page.evaluate(() => {
    localStorage.setItem('sovereign-will-maps', JSON.stringify({
      'Preview map': {
        name: 'Preview map', cols: 128, rows: 128, hall: [1920, 1920],
        waterRuns: [[20, 20, 20]], sandRuns: [], savannaRuns: [], beachRuns: [],
        resources: {}, apples: [], spawners: [], boars: [], outposts: [], ruins: [], buildings: []
      }
    }));
    showMenuScreen('editor');
  });
  await page.locator('[data-editor-generate="off"]').click();
  await page.locator('[data-editor-size="custom"]').click();
  await page.locator('#editor-map-cols').fill('128');
  await page.locator('#editor-map-cols').dispatchEvent('change');
  await page.locator('#editor-map-rows').fill('512');
  await page.locator('#editor-map-rows').dispatchEvent('change');
  const emptyPreview = await page.locator('[data-screen="editor"] [data-world-preview]').evaluate(canvas => {
    const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let minX = canvas.width, maxX = -1, minY = canvas.height, maxY = -1;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i + 1] > pixels[i] && pixels[i + 1] > pixels[i + 2]) {
        const pixel = i / 4, x = pixel % canvas.width, y = Math.floor(pixel / canvas.width);
        minX = Math.min(minX, x); maxX = Math.max(maxX, x);
        minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      }
    }
    return {
      kind: canvas.dataset.previewKind,
      aspect: (maxX - minX + 1) / (maxY - minY + 1),
      size: [canvas.dataset.cols, canvas.dataset.rows],
      outside: [...pixels.slice(0, 3)]
    };
  });
  expect(emptyPreview.kind).toBe('empty-editor');
  expect(emptyPreview.size).toEqual(['128', '512']);
  expect(emptyPreview.aspect).toBeGreaterThan(0.2);
  expect(emptyPreview.aspect).toBeLessThan(0.3);
  expect(emptyPreview.outside).toEqual([0, 0, 0]);

  await page.locator('[data-editor-generate="on"]').click();
  const generatedAspect = await page.locator('[data-screen="editor"] [data-world-preview]').evaluate(canvas => {
    const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let minX = canvas.width, maxX = -1, minY = canvas.height, maxY = -1;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] === 0 && pixels[i + 1] === 0 && pixels[i + 2] === 0) continue;
      const pixel = i / 4, x = pixel % canvas.width, y = Math.floor(pixel / canvas.width);
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    }
    return {
      kind: canvas.dataset.previewKind,
      aspect: (maxX - minX + 1) / (maxY - minY + 1),
      size: [canvas.dataset.cols, canvas.dataset.rows],
      outside: [...pixels.slice(0, 3)]
    };
  });
  expect(generatedAspect.kind).toBe('generated-world');
  expect(generatedAspect.size).toEqual(['128', '512']);
  expect(generatedAspect.aspect).toBeGreaterThan(0.1);
  expect(generatedAspect.aspect).toBeLessThan(0.5);
  expect(generatedAspect.outside).toEqual([0, 0, 0]);

  await page.locator('#editor-open-maps').click();
  await expect(page.locator('#map-manager-list .saved-map-preview')).toHaveCount(0);
  await page.locator('[data-screen="maps"] [data-back]').click();
  await page.locator('[data-screen="editor"] [data-back]').click();
  await page.locator('#open-modes').click();
  await page.locator('#mode-endless').click();
  const randomPreviewSize = await page.locator('#endless-world-preview').evaluate(canvas => {
    const { width, height } = canvas.getBoundingClientRect();
    return [width, height];
  });
  await page.locator('[data-map-source="custom"]').click();
  await page.locator('#endless-open-maps').click();
  await page.locator('#map-manager-list [data-map="Preview map"]').click();
  const savedPreview = await page.locator('#endless-custom-map-preview').evaluate(canvas => {
    const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    const waterPixel = (20 * canvas.width + 20) * 4;
    const { width, height } = canvas.getBoundingClientRect();
    return {
      kind: canvas.dataset.previewKind,
      water: pixels[waterPixel + 2] > pixels[waterPixel + 1] && pixels[waterPixel + 1] > pixels[waterPixel],
      waterColor: { r: pixels[waterPixel], g: pixels[waterPixel + 1], b: pixels[waterPixel + 2] },
      outside: [...pixels.slice(0, 3)],
      size: [width, height]
    };
  });
  expect(savedPreview.kind).toBe('saved-map');
  expect(savedPreview.water).toBe(true);
  expect(savedPreview.waterColor).toEqual({ r: expect.any(Number), g: expect.any(Number), b: expect.any(Number) });
  expect(savedPreview.waterColor.r).toBeLessThan(36);
  expect(savedPreview.waterColor.g).toBeLessThan(80);
  expect(savedPreview.waterColor.b).toBeLessThan(110);
  expect(savedPreview.outside).toEqual([0, 0, 0]);
  expect(savedPreview.size).toEqual(randomPreviewSize);
});

test('editor raft wrecks preserve beach sand and survive map save/load', async ({ page }) => {
  await openGame(page);
  const result = await page.evaluate(async () => {
    const { EDITOR_LISTS, EDITOR_TOOLS, applyEditorTool, clearEditorTile, hasSomethingOn } =
      await import('/js/modes/editor/editor.tools.js');
    const { loadCustomMap, serializeMap } = await import('/js/modes/editor/editor.maps.js');
    game.gameMode = 'editor';
    const gx = 6, gy = 6, x = gx * TILE_SIZE + 15, y = gy * TILE_SIZE + 15;
    game.desertTiles = game.desertTiles.filter(tile => tile.x !== x || tile.y !== y);
    game.beachTiles = game.beachTiles.filter(tile => tile.x !== x || tile.y !== y);
    game.raftWrecks = [];
    game.desertTiles.push({ x, y });
    game.beachTiles.push({ x, y });
    const tool = EDITOR_TOOLS.find(item => item.id === 'raft_wreck');
    applyEditorTool(tool, gx, gy, false);
    const placed = game.raftWrecks.some(wreck => wreck.x === x && wreck.y === y);
    const terrainPreserved = game.desertTiles.some(tile => tile.x === x && tile.y === y) &&
      game.beachTiles.some(tile => tile.x === x && tile.y === y);
    const eraseRecognizesWreck = hasSomethingOn(x, y);
    const saved = serializeMap('Wreck on beach');
    game.raftWrecks = [];
    loadCustomMap(saved);
    const roundTrip = game.raftWrecks.some(wreck => wreck.x === x && wreck.y === y) &&
      game.desertTiles.some(tile => tile.x === x && tile.y === y) &&
      game.beachTiles.some(tile => tile.x === x && tile.y === y);
    clearEditorTile(x, y);
    return {
      placed,
      terrainPreserved,
      eraseRecognizesWreck,
      roundTrip,
      editorListIncludesWrecks: EDITOR_LISTS.includes('raftWrecks'),
      eraseKeepsTerrain: !game.raftWrecks.some(wreck => wreck.x === x && wreck.y === y) &&
        game.desertTiles.some(tile => tile.x === x && tile.y === y) &&
        game.beachTiles.some(tile => tile.x === x && tile.y === y)
    };
  });
  expect(result).toEqual({
    placed: true,
    terrainPreserved: true,
    eraseRecognizesWreck: true,
    roundTrip: true,
    editorListIncludesWrecks: true,
    eraseKeepsTerrain: true
  });
});
