import { test, expect } from './helpers.mjs';
import { openGame, started } from './helpers.mjs';

// Battle mode from the main menu, with taps placed straight in world coordinates
async function openBattle(page, size) {
  const errors = await openGame(page);
  await page.evaluate(() => showMenuScreen('home'));
  await page.evaluate(() => showMenuScreen('modes')); await page.click('#mode-battles');
  await expect(page.locator('[data-screen="battle"]')).toBeVisible();
  if (size) await page.click(`[data-screen="battle"] [data-battle-size="${size}"]`);
  await page.click('#battle-play');
  await expect(page.locator('[data-battle-category="units"]')).toBeVisible();
  return errors;
}

// A category's sheet, open (its dock button opens it, and closes it if it's the one open)
async function showCategory(page, category) {
  const button = page.locator(`[data-battle-category="${category}"]`);
  if (!(await button.evaluate(b => b.classList.contains('active')))) await button.click();
  await expect(page.locator('#battle-panel')).toBeVisible();
}

test('battle mode: an empty field split in two, placing and removing units (#38)', async ({ page }) => {
  await openBattle(page);
  const r = await page.evaluate(() => {
    const at = (gx, gy) => ({ x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 });
    const left = at(10, 10), right = at(30, 10);
    battle.preset = 'humans:sword'; battleTap(left.x, left.y);
    battle.preset = 'humans:big_spear'; battleTap(right.x, right.y);
    const placed = { settlers: settlers.length, enemies: enemies.length, green: settlers[0] && settlers[0].weapon, red: enemies[0] && enemies[0].type };
    battleTap(left.x, left.y); // again: taken away
    return {
      field: { trees: trees.length, water: waterTiles.length, rock: naturalRocks.length, boars: boars.length },
      placed, afterRemove: settlers.length
    };
  });
  expect(r.field).toEqual({ trees: 0, water: 0, rock: 0, boars: 0 });
  expect(r.placed).toEqual({ settlers: 1, enemies: 1, green: 'sword', red: 'big' });
  expect(r.afterRemove).toBe(0);
});

test('battle can place katana fighters on either side', async ({ page }) => {
  await openBattle(page);
  const result = await page.evaluate(() => {
    const at = gx => ({ x: gx * TILE_SIZE + 15, y: 10 * TILE_SIZE + 15 });
    battle.preset = 'humans:katana';
    battleTap(at(10).x, at(10).y);
    battleTap(at(30).x, at(30).y);
    return {
      friendly: settlers[0]?.weapon,
      enemy: enemies[0]?.weapon,
      normal: !!getBattlePreset('humans:katana'),
      big: !!getBattlePreset('humans:big_katana')
    };
  });
  expect(result).toEqual({ friendly: 'katana', enemy: 'katana', normal: true, big: true });
  await expect(page.locator('#battle-presets [data-preset="humans:katana"]')).toContainText('Катана');
});

test('battle units return to their placed level after each match', async ({ page }) => {
  await openBattle(page);
  const result = await page.evaluate(() => {
    const y = 10 * TILE_SIZE + 15;
    setBattleLevel(2);
    battle.preset = 'humans:sword';
    battleTap(10 * TILE_SIZE + 15, y);
    battleTap(30 * TILE_SIZE + 15, y);
    const initialLevel = getUnitLevel(settlers[0]);
    const finishRound = () => {
      startBattleFight();
      addUnitExperience(settlers[0], 100, 'melee');
      const trainedLevel = getUnitLevel(settlers[0]);
      enemies[0].hp = 0;
      updateBattle(1 / 60);
      updateBattle(5);
      return { trainedLevel, resetLevel: getUnitLevel(settlers[0]) };
    };
    const first = finishRound();
    const second = finishRound();
    return { initialLevel, first, second };
  });
  expect(result).toEqual({
    initialLevel: 2,
    first: { trainedLevel: 3, resetLevel: 2 },
    second: { trainedLevel: 3, resetLevel: 2 }
  });
});

test('battle unit faction categories can be collapsed and stay collapsed after choosing another unit', async ({ page }) => {
  await openBattle(page);
  await showCategory(page, 'units');
  const humans = page.locator('#battle-presets [data-battle-faction="humans"]');
  const neutral = page.locator('#battle-presets [data-battle-faction="neutral"]');
  await expect(page.locator('#battle-presets')).toHaveClass(/sheet-groups/);
  await expect(humans).toHaveClass(/sheet-group/);
  await humans.locator('[data-battle-faction-toggle]').click();
  await expect(humans.locator('.tile-grid')).toBeHidden();
  await expect(humans.locator('[data-battle-faction-toggle]')).toHaveAttribute('aria-expanded', 'false');
  await neutral.locator('[data-battle-faction-toggle]').click();
  await expect(neutral.locator('.tile-grid')).toBeHidden();
  await page.locator('#battle-presets [data-preset="undead:sword"]').click();
  await expect(page.locator('#battle-presets [data-battle-faction="humans"] .tile-grid')).toBeHidden();
  await expect(page.locator('#battle-presets [data-battle-faction="neutral"] .tile-grid')).toBeHidden();
});

test('switching to savanna fills the battle field without adding map resources', async ({ page }) => {
  await openBattle(page);
  const field = await page.evaluate(() => {
    setBattleField('glade');
    setBattleField('savanna');
    return {
      savannaTiles: game.savannaTiles.length,
      area: game.COLS * game.ROWS,
      otherTerrain: game.waterTiles.length + game.desertTiles.length + game.beachTiles.length,
      resources: [game.trees, game.cacti, game.boulders, game.grassList, game.berryBushes,
        game.sticks, game.pebbles, game.logs, game.ironOres, game.coalOres, game.boars, game.naturalRocks]
        .reduce((count, list) => count + list.length, 0)
    };
  });
  expect(field).toEqual({
    savannaTiles: field.area, area: field.area, otherTerrain: 0, resources: 0
  });
});

test('battle nature tools place ground and resources and keep them when the field changes', async ({ page }) => {
  await openBattle(page);
  await page.click('[data-battle-category="nature"]');
  await expect(page.locator('#battle-panel')).toHaveAttribute('data-category', 'nature');
  await expect(page.locator('[data-battle-category="nature"]')).toHaveText('Окружение');
  expect(await page.locator('.dock-row[data-hud-mode="battle"] [data-battle-category]')
    .evaluateAll(buttons => buttons.map(button => button.dataset.battleCategory)))
    .toEqual(['units', 'nature', 'buildings']);
  await expect(page.locator('#battle-panel .battle-unit-setup')).toBeHidden();
  await expect(page.locator('#battle-presets')).toHaveClass(/sheet-groups/);
  await expect(page.locator('#battle-presets .sheet-group > .panel-heading')).toHaveText(['Земля', 'Природа', 'Руда']);
  expect(await page.locator('#battle-presets [data-preset]').evaluateAll(buttons =>
    buttons.filter(button => button.closest('.sheet-group')?.querySelector('.panel-heading')?.textContent === 'Земля')
      .map(button => button.dataset.preset)))
    .toEqual(['erase', 'water', 'rock', 'grass_ground', 'sand', 'savanna']);
  await expect(page.locator('#battle-presets [data-preset="grass_ground"]')).toBeVisible();
  await expect(page.locator('#battle-presets [data-preset="grass_ground"] .ic-grass_ground')).toHaveCount(1);
  await expect(page.locator('#battle-presets [data-preset="tree"]')).toBeVisible();
  await expect(page.locator('#battle-presets [data-preset="boar"]')).toBeVisible();

  await page.locator('#battle-presets [data-preset="tree"]').click();
  let placed = await page.evaluate(() => {
    const x = 10 * TILE_SIZE + 15, y = 10 * TILE_SIZE + 15;
    battleTap(x, y);
    setBattleField('desert');
    return { trees: game.trees.length, palm: game.trees[0]?.palm, savedTool: loadData('battle-choices', null)?.natureTool };
  });
  expect(placed).toEqual({ trees: 1, palm: true, savedTool: 'tree' });

  await page.locator('#battle-presets [data-preset="boar"]').click();
  placed = await page.evaluate(() => {
    const x = 11 * TILE_SIZE + 15, y = 10 * TILE_SIZE + 15;
    battleTap(x, y);
    setBattleField('savanna');
    return { boars: game.boars.length, savedTool: loadData('battle-choices', null)?.natureTool };
  });
  expect(placed).toEqual({ boars: 1, savedTool: 'boar' });

  await page.locator('#battle-presets [data-preset="water"]').click();
  placed = await page.evaluate(() => {
    const x = 10 * TILE_SIZE + 15, y = 10 * TILE_SIZE + 15;
    battleTap(x, y);
    setBattleField('savanna');
    const afterPlace = { water: game.waterTiles.length, savanna: game.savannaTiles.length, trees: game.trees.length };
    const area = game.COLS * game.ROWS;
    battle.natureTool = 'erase';
    battleTap(x, y);
    return { area, afterPlace, afterErase: { water: game.waterTiles.length, savanna: game.savannaTiles.length, trees: game.trees.length } };
  });
  expect(placed.afterPlace).toEqual({ water: 1, savanna: placed.area - 1, trees: 0 });
  expect(placed.afterErase).toEqual({ water: 0, savanna: placed.area, trees: 0 });
});

test('battle nature surfaces on Backrooms floor tiles restore the Backrooms floor when erased', async ({ page }) => {
  await openBattle(page, 'small');
  const surfacePixels = await page.evaluate(() => {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const entries = ['water', 'grass', 'sand', 'savanna'].map((ground, i) => ({ gx: i + 2, gy: 2, ground }));
    drawBackroomsGroundTiles(entries);
    const pixels = entries.map(entry => {
      const { data } = ctx.getImageData(entry.gx * TILE_SIZE + 15, entry.gy * TILE_SIZE + 15, 1, 1);
      return [...data];
    });
    ctx.restore();
    return pixels;
  });
  expect(surfacePixels[0][2]).toBeGreaterThan(surfacePixels[0][0] + 50);
  expect(surfacePixels[1][1]).toBeGreaterThan(surfacePixels[1][0] + 15);
  expect(surfacePixels[2][0]).toBeGreaterThan(surfacePixels[2][1] + 20);
  expect(surfacePixels[3][0]).toBeGreaterThan(surfacePixels[3][2] + 30);
  const result = await page.evaluate(() => {
    activateBattleBackrooms();
    const walls = new Set(game.buildings.filter(building => building.battleMazeWall)
      .map(wall => `${Math.floor(wall.x / TILE_SIZE)},${Math.floor(wall.y / TILE_SIZE)}`));
    let floor = null;
    for (let gy = 2; gy < game.ROWS - 2 && !floor; gy++) {
      for (let gx = 2; gx < game.COLS - 2; gx++) {
        if (!walls.has(`${gx},${gy}`)) { floor = { gx, gy }; break; }
      }
    }
    if (!floor) throw new Error('Backrooms maze has no floor tile');
    const x = floor.gx * TILE_SIZE + 15, y = floor.gy * TILE_SIZE + 15;
    const wallCount = walls.size;
    battle.category = 'nature';
    battle.natureTool = 'water';
    battleTap(x, y);
    const water = game.waterTiles.length;
    battle.natureTool = 'sand';
    battleTap(x, y);
    const sand = { water: game.waterTiles.length, tiles: game.desertTiles.length };
    battle.natureTool = 'savanna';
    battleTap(x, y);
    const savanna = {
      water: game.waterTiles.length,
      sand: game.desertTiles.length,
      tiles: game.savannaTiles.length
    };
    battle.natureTool = 'erase';
    battleTap(x, y);
    battle.natureTool = 'grass_ground';
    battleTap(x, y);
    const grassGround = battle.environment.find(entry => entry.gx === floor.gx && entry.gy === floor.gy)?.ground;
    const grassSurfaces = {
      water: game.waterTiles.length,
      sand: game.desertTiles.length,
      savanna: game.savannaTiles.length
    };
    battle.natureTool = 'erase';
    battleTap(x, y);
    const erased = { water: game.waterTiles.length, sand: game.desertTiles.length, environment: battle.environment.length };
    const objectTools = ['boulder', 'cactus', 'stick', 'grass', 'pebble', 'berry_bush', 'rock',
      'iron_ore', 'iron_spawner', 'tree', 'boar'];
    const floorTiles = [];
    for (let gy = 2; gy < game.ROWS - 2 && floorTiles.length < objectTools.length; gy++) {
      for (let gx = 2; gx < game.COLS - 2 && floorTiles.length < objectTools.length; gx++) {
        if (!walls.has(`${gx},${gy}`) && (gx !== floor.gx || gy !== floor.gy)) floorTiles.push({ gx, gy });
      }
    }
    objectTools.forEach((tool, i) => {
      battle.natureTool = tool;
      battleTap(floorTiles[i].gx * TILE_SIZE + 15, floorTiles[i].gy * TILE_SIZE + 15);
    });
    return {
      field: battle.field,
      water,
      sand,
      savanna,
      grassGround,
      grassSurfaces,
      erased,
      objects: {
        boulders: game.boulders.length,
        cacti: game.cacti.length,
        sticks: game.sticks.length,
        grass: game.grassList.length,
        pebbles: game.pebbles.length,
        berryBushes: game.berryBushes.length,
        naturalRocks: game.naturalRocks.length,
        ironOres: game.ironOres.length,
        trees: game.trees.length,
        boars: game.boars.length
      },
      wallsBefore: wallCount,
      wallsAfter: game.buildings.filter(building => building.battleMazeWall).length
    };
  });
  expect(result.field).toBe('backrooms');
  expect(result.water).toBe(1);
  expect(result.sand).toEqual({ water: 0, tiles: 1 });
  expect(result.savanna).toEqual({ water: 0, sand: 0, tiles: 1 });
  expect(result.grassGround).toBe('grass');
  expect(result.grassSurfaces).toEqual({ water: 0, sand: 0, savanna: 0 });
  expect(result.erased).toEqual({ water: 0, sand: 0, environment: 0 });
  expect(result.objects).toEqual({
    boulders: 1, cacti: 1, sticks: 1, grass: 1, pebbles: 1, berryBushes: 1, naturalRocks: 2, ironOres: 1, trees: 1, boars: 1
  });
  expect(result.wallsAfter).toBe(result.wallsBefore);
});

test('battle menu and Battle settings choose and apply the battlefield size', async ({ page }) => {
  await openGame(page);
  await page.evaluate(() => showMenuScreen('home'));
  await page.evaluate(() => showMenuScreen('modes')); await page.click('#mode-battles');
  await expect(page.locator('[data-screen="battle"] [data-battle-size="medium"]')).toHaveClass(/active/);
  for (const [size, label] of [['small', '20x13'], ['medium', '40x26'], ['large', '80x52']]) {
    await expect(page.locator(`[data-screen="battle"] [data-battle-size="${size}"]`)).toHaveText(label);
    await expect(page.locator(`[data-sheet="battle-settings"] [data-battle-size="${size}"]`)).toHaveText(label);
  }
  const activeColors = await page.evaluate(() => [
    getComputedStyle(document.querySelector('[data-screen="battle"] [data-battle-size="medium"]')).backgroundColor,
    getComputedStyle(document.querySelector('.map-option.active')).backgroundColor
  ]);
  expect(activeColors[0]).toBe(activeColors[1]);
  await page.click('[data-screen="battle"] [data-battle-difficulty="hard"]');
  await page.click('[data-screen="battle"] [data-battle-field="desert"]');
  await page.click('[data-screen="battle"] [data-battle-size="custom"]');
  await page.locator('#battle-menu-cols').fill('15');
  await page.locator('#battle-menu-rows').fill('10');
  await page.locator('#battle-menu-rows').press('Tab');
  await expect(page.locator('#battle-menu-cols')).toHaveValue('20');
  await expect(page.locator('#battle-menu-rows')).toHaveValue('13');
  await page.locator('#battle-menu-cols').fill('50');
  await page.locator('#battle-menu-rows').fill('30');
  await page.locator('#battle-menu-rows').press('Tab');
  await expect(page.locator('#battle-menu-cols')).toHaveValue('50');
  await expect(page.locator('#battle-menu-rows')).toHaveValue('30');
  await page.reload();
  await page.evaluate(() => showMenuScreen('home'));
  await page.evaluate(() => showMenuScreen('modes')); await page.click('#mode-battles');
  await expect(page.locator('[data-screen="battle"] [data-battle-difficulty="hard"]')).toHaveClass(/active/);
  await expect(page.locator('[data-screen="battle"] [data-battle-field="desert"]')).toHaveClass(/active/);
  await expect(page.locator('[data-screen="battle"] [data-battle-size="custom"]')).toHaveClass(/active/);
  await expect(page.locator('#battle-menu-cols')).toHaveValue('50');
  await expect(page.locator('#battle-menu-rows')).toHaveValue('30');

  await page.click('#battle-play');

  const initialSize = await page.evaluate(() => ({ cols: COLS, rows: ROWS, difficulty: game.gameDifficulty, field: battle.field }));
  expect(initialSize).toEqual({ cols: 50, rows: 30, difficulty: 'hard', field: 'desert' });

  await page.evaluate(() => {
    battle.preset = 'humans:sword';
    battleTap(10 * TILE_SIZE + 15, 10 * TILE_SIZE + 15);
    battleTap(30 * TILE_SIZE + 15, 10 * TILE_SIZE + 15);
  });
  await page.click('[data-dock="battle-settings"]');
  await page.click('[data-sheet="battle-settings"] [data-battle-size="custom"]');
  await page.locator('#battle-field-cols').fill('150');
  await page.locator('#battle-field-rows').fill('140');
  await page.locator('#battle-field-rows').press('Tab');

  const resized = await page.evaluate(() => ({
    cols: COLS,
    rows: ROWS,
    settlers: settlers.length,
    enemies: enemies.length,
    sides: [battleSide(settlers[0].x), battleSide(enemies[0].x)],
    savedSize: [loadData('battle-choices', null)?.fieldCols, loadData('battle-choices', null)?.fieldRows]
  }));
  expect(resized).toEqual({ cols: 128, rows: 128, settlers: 1, enemies: 1, sides: ['green', 'red'], savedSize: [128, 128] });
  await page.reload();
  await page.evaluate(() => showMenuScreen('home'));
  await page.evaluate(() => showMenuScreen('modes')); await page.click('#mode-battles');
  await expect(page.locator('[data-screen="battle"] [data-battle-difficulty="hard"]')).toHaveClass(/active/);
  await expect(page.locator('[data-screen="battle"] [data-battle-field="desert"]')).toHaveClass(/active/);
  await expect(page.locator('[data-screen="battle"] [data-battle-size="custom"]')).toHaveClass(/active/);
  await expect(page.locator('#battle-menu-cols')).toHaveValue('128');
  await expect(page.locator('#battle-menu-rows')).toHaveValue('128');
});

test('battle highlight has setup-only or always modes', async ({ page }) => {
  await openBattle(page);
  await page.click('[data-dock="battle-settings"]');
  await page.evaluate(() => {
    setBattleColor('green', '#3498db');
    setBattleColor('red', '#9b59b6');
  });
  const capture = () => page.evaluate(() => {
    const fills = [], originalFill = ctx.fillRect, originalStroke = ctx.stroke;
    ctx.fillRect = function (...args) {
      fills.push({ color: ctx.fillStyle, alpha: ctx.globalAlpha, rect: args });
      return originalFill.apply(this, args);
    };
    let strokes = 0;
    ctx.stroke = function (...args) { strokes++; return originalStroke.apply(this, args); };
    try { drawBattleOverlay(); } finally { ctx.fillRect = originalFill; ctx.stroke = originalStroke; }
    const saved = loadData('battle-choices', null);
    return { fills, strokes, saved: saved && saved.fieldHighlight };
  });

  await expect(page.locator('[data-battle-highlight="setup"]')).toHaveClass(/on/);
  const setupOn = await capture();
  expect(setupOn.fills.map(fill => fill.color)).toEqual(['#3498db', '#9b59b6']);
  expect(setupOn.strokes).toBe(1);

  await page.evaluate(() => battle.phase = 'fight');
  const fightOff = await capture();
  expect(fightOff.fills).toEqual([]);
  expect(fightOff.strokes).toBe(0);

  await page.click('[data-battle-highlight="always"]');
  const fightOn = await capture();
  expect(fightOn.fills.map(fill => fill.color)).toEqual(['#3498db', '#9b59b6']);
  expect(fightOn.strokes).toBe(1);
});

test('battle taps cannot select a friendly unit or mark an enemy during a fight', async ({ page }) => {
  await openBattle(page);
  const result = await page.evaluate(() => {
    const at = (gx, gy) => ({ x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 });
    battle.preset = 'humans:sword'; battleTap(at(10, 10).x, at(10, 10).y);
    battle.preset = 'humans:sword'; battleTap(at(30, 10).x, at(30, 10).y);
    startBattleFight();
    mouse.x = settlers[0].x; mouse.y = settlers[0].y; handleCanvasClick();
    mouse.x = enemies[0].x; mouse.y = enemies[0].y; handleCanvasClick();
    return {
      phase: battle.phase,
      selected: game.selectedSettler,
      selectedGroup: game.selectedGroup.length,
      target: settlers[0].orderTarget,
      marked: enemies[0].markedTarget
    };
  });
  expect(result).toEqual({ phase: 'fight', selected: null, selectedGroup: 0, target: undefined, marked: undefined });
});

test('a battle can be cancelled while the winner is being shown', async ({ page }) => {
  await openBattle(page);
  await page.evaluate(() => {
    const at = (gx, gy) => ({ x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 });
    battle.lineup = [];
    battle.preset = 'humans:sword';
    battleTap(at(10, 10).x, at(10, 10).y);
    battleTap(at(30, 10).x, at(30, 10).y);
    startBattleFight();
    battle.winner = 'green';
    battle.phase = 'result';
    battle.resultTimer = BATTLE_RESULT_SECONDS;
    renderBattlePanel();
  });
  await expect(page.locator('#battle-cancel')).toBeVisible();
  await page.click('#battle-cancel');
  expect(await page.evaluate(() => ({
    phase: battle.phase,
    winner: battle.winner,
    resultTimer: battle.resultTimer,
    settlers: settlers.length,
    enemies: enemies.length
  }))).toEqual({ phase: 'setup', winner: null, resultTimer: 0, settlers: 1, enemies: 1 });
});

test('Battles can zoom out enough to see the whole field', async ({ page }) => {
  await openBattle(page);
  const r = await page.evaluate(() => {
    const battleMin = getMinZoom();
    game.gameMode = 'endless';
    const endlessMin = getMinZoom();
    game.gameMode = 'battle';
    setZoom(0);
    const view = getViewRect();
    return { battleMin, endlessMin, zoom: camera.zoom, view, width: WORLD_WIDTH, height: WORLD_HEIGHT };
  });
  expect(r.battleMin).toBeLessThan(r.endlessMin);
  expect(r.zoom).toBe(r.battleMin);
  expect(r.view.x0).toBeLessThan(0);
  expect(r.view.y0).toBeLessThan(0);
  expect(r.view.x1).toBeGreaterThan(r.width);
  expect(r.view.y1).toBeGreaterThan(r.height);
});

test('one Units sheet for both sides; battle buildings use Endless Build categories (#142, #279, #326)', async ({ page }) => {
  await openBattle(page);
  await showCategory(page, 'units');
  const sheet = await page.locator('#battle-presets > [data-battle-faction]').evaluateAll(groups => groups.map(group => ({
    name: group.querySelector('.panel-heading').textContent,
    tiles: [...group.querySelectorAll('[data-preset]')].map(button => button.dataset.preset)
  })));
  expect(sheet.map(s => s.name)).toEqual(['Люди', 'Демоны', 'Нежить', 'Нейтральные существа']);
  const order = ids => ids.map(id => id.split(':')[1]);
  expect(order(sheet[0].tiles)).toEqual(['fist', 'club', 'sword', 'spear', 'iron_sword', 'katana', 'iron_spear', 'bow', 'crossbow', 'medic', 'pet']); // (the big ones are the Big switch's, #326)
  expect(order(sheet[1].tiles)).toEqual(order(sheet[0].tiles)); // (a medic with a bag: the demons' too)
  expect(order(sheet[2].tiles)).toEqual(['fist', 'club', 'sword', 'spear', 'iron_sword', 'katana', 'iron_spear', 'bow', 'crossbow', 'necromancer', 'pet']);
  expect(sheet[3].tiles).toEqual(['neutral:ancient_stone_golem']);
  const golemCard = page.locator('[data-preset="neutral:ancient_stone_golem"]');
  await expect(golemCard.locator('.tile-name b')).toHaveText('Древний каменный голем');
  await expect(golemCard.locator('.tile-name i.ic-ancient_stone_golem')).toHaveCount(1);
  await expect(golemCard.locator('.tile-name i.ic-giant, .tile-name i.ic-fist')).toHaveCount(0);
  await expect(golemCard.locator('.tile-cost')).toHaveText('400 40');
  expect(await page.locator('[data-battle-category="units"]').innerText()).toBe('Юниты');
  await expect(page.locator('#battle-factions')).toHaveCount(0); // (no sub-tabs)
  await expect(page.locator('[data-battle-gear="armor"]')).toBeVisible();
  await expect(page.locator('[data-battle-gear="banner"]')).toBeVisible();
  await showCategory(page, 'buildings');
  await expect(page.locator('[data-battle-gear="armor"]')).toBeHidden();
  const groups = await page.locator('#battle-presets > .sheet-group').evaluateAll(elements => elements.map(group => ({
    heading: group.querySelector('.panel-heading')?.textContent,
    tiles: [...group.querySelectorAll('[data-preset]')].map(button => button.dataset.preset)
  })));
  expect(groups.map(group => group.heading)).toEqual(['Оборона', 'Поселение', 'Хозяйство']);
  const buildStyle = await page.locator('#battle-presets').evaluate(element => ({
    display: getComputedStyle(element).display,
    frame: getComputedStyle(element.firstElementChild).borderTopStyle,
    radius: getComputedStyle(element.firstElementChild).borderTopLeftRadius
  }));
  expect(buildStyle).toEqual({ display: 'flex', frame: 'solid', radius: '8px' });
  const shown = await page.$$eval('#battle-presets .tile', bs => bs.map(b => b.dataset.preset));
  expect(shown).toEqual(expect.arrayContaining(['wall_wood', 'watchtower', 'grave', 'portal', 'sacrifice_circle']));
  expect(groups[0].tiles).toEqual(expect.arrayContaining(['wall_wood', 'watchtower']));
  expect(groups[1].tiles).toEqual(['tent', 'demon_den', 'grave', 'workshop', 'smithy', 'campfire', 'smelter']);
  expect(groups[2].tiles).toEqual(expect.arrayContaining(['warehouse', 'corpse_pit', 'dummy', 'torch', 'portal', 'sacrifice_circle']));
});

test('battle pet cards show their pet icons without fist icons', async ({ page }) => {
  await openBattle(page);
  await showCategory(page, 'units');
  const pets = await page.locator('#battle-presets .tile[data-preset$=":pet"]').evaluateAll(tiles =>
    tiles.map(tile => ({
      preset: tile.dataset.preset,
      icons: [...tile.querySelectorAll('.tile-name i')].map(icon =>
        [...icon.classList].find(name => name.startsWith('ic-'))?.slice(3))
    })));
  expect(pets).toEqual([
    { preset: 'humans:pet', icons: ['dog'] },
    { preset: 'demons:pet', icons: ['beast'] },
    { preset: 'undead:pet', icons: ['ghost'] }
  ]);
});

test('holding Units for five seconds unlocks the battle rifle and releasing resets progress', async ({ page }) => {
  await openBattle(page);
  expect(await page.locator('[data-preset="humans:rifle"]').count()).toBe(0);
  const units = page.locator('[data-battle-category="units"]');
  await units.evaluate(button => { for (let i = 0; i < 10; i++) button.click(); });
  expect(await page.evaluate(() => battle.rifleUnlocked)).toBe(false);
  await units.dispatchEvent('pointerdown', { pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0 });
  await page.waitForTimeout(300);
  await page.evaluate(() => window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1, pointerType: 'mouse' })));
  await page.waitForTimeout(100);
  expect(await page.evaluate(() => battle.rifleUnlocked)).toBe(false);
  await units.dispatchEvent('pointerdown', { pointerId: 2, pointerType: 'mouse', isPrimary: true, button: 0 });
  await page.waitForTimeout(5100);
  expect(await page.evaluate(() => battle.rifleUnlocked)).toBe(true);
  await page.evaluate(() => window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 2, pointerType: 'mouse' })));
  await units.click();
  await expect(page.locator('#battle-panel')).toHaveClass(/open/);
  await expect(page.locator('[data-preset="humans:rifle"]')).toBeVisible();
  const result = await page.evaluate(() => {
    const at = (gx, gy) => ({ x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 });
    battle.preset = 'humans:rifle';
    const green = at(10, 10), red = at(30, 10);
    battleTap(green.x, green.y);
    battleTap(red.x, red.y);
    const player = settlers[0];
    const aimingHand = bowDraw(player).other;
    for (let i = 0; i < 30; i++) {
      player.attackCooldown = 0;
      performAttack(player, player.x + 100, player.y);
    }
    const reloadingHand = bowDraw(player).other;
    return {
      unlocked: battle.rifleUnlocked,
      rosterCount: document.querySelectorAll('[data-preset$=":rifle"]').length,
      player: { weapon: player.weapon, camouflage: player.camouflage, ammo: player.rifleAmmo, reload: player.attackCooldown },
      enemy: { weapon: enemies[0].weapon, camouflage: enemies[0].camouflage, ammo: enemies[0].rifleAmmo },
      hands: { aim: aimingHand, reload: reloadingHand },
      bullets: game.projectiles.filter(projectile => projectile.bullet).length
    };
  });
  expect(result.unlocked).toBe(true);
  expect(result.rosterCount).toBeGreaterThanOrEqual(3);
  expect(result.player).toEqual({ weapon: 'rifle', camouflage: true, ammo: 0, reload: 2.4 });
  expect(result.enemy).toEqual({ weapon: 'rifle', camouflage: true, ammo: 30 });
  expect(result.hands.aim.x).toBeGreaterThan(8);
  expect(Math.abs(result.hands.aim.y)).toBeLessThan(1);
  expect(result.hands.reload.y).toBeGreaterThan(result.hands.aim.y + 2);
  expect(result.bullets).toBe(30);
});

test('any unit on either side: on the left one of yours, on the right an enemy, the  very same unit (#326)', async ({ page }) => {
  await openBattle(page);
  const r = await page.evaluate(() => {
    const at = (gx, gy) => ({ x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 });
    const wrong = [];
    for (const preset of BATTLE_PRESETS) {
      battle.lineup = []; battle.category = 'units'; battle.preset = preset.id;
      battleTap(at(10, 10).x, at(10, 10).y); battleTap(at(30, 10).x, at(30, 10).y);
      const s = settlers[0], en = enemies[0];
      const foe = en && enemyPlayerUnit(getEnemyDef(en));
      const mine = s && { type: s.type, weapon: s.weapon, tool: s.tool === 'none' ? null : s.tool };
      if (!s || !en || JSON.stringify(mine) !== JSON.stringify({ type: foe.type, weapon: foe.weapon, tool: foe.tool || null })) wrong.push([preset.id, mine, foe]);
    }
    return { wrong, count: BATTLE_PRESETS.length };
  });
  expect(r.wrong).toEqual([]);
  expect(r.count).toBe(64); // (the big ones too, #326: katana and ranged/trade presets have matching big bodies)
});

test('the ancient stone golem starts active for either side in Battle', async ({ page }) => {
  await openBattle(page);
  const result = await page.evaluate(() => {
    const at = gx => ({ x: gx * TILE_SIZE + 15, y: 10 * TILE_SIZE + 15 });
    battle.preset = 'neutral:ancient_stone_golem';
    battleTap(at(10).x, at(10).y);
    battleTap(at(30).x, at(30).y);
    battleTap(at(12).x, at(12).y);
    battleTap(at(32).x, at(32).y);
    const shape = unit => ({ variant: unit.golemVariant, female: unit.look.female, maxHp: unit.maxHp });
    const target = enemies[0], attacker = settlers[0];
    attacker.x = target.x - 20;
    attacker.y = target.y;
    game.worldSeed.setState(1);
    const hpBefore = target.hp;
    performAttack(attacker, target.x, target.y, false, target);
    return {
      green: settlers.map(unit => ({ golem: unit.ancientStoneGolem, active: unit.golemActive, type: unit.type, ...shape(unit) })),
      red: enemies.map(unit => ({ golem: unit.ancientStoneGolem, active: unit.golemActive, asleep: unit.asleep, type: unit.enemyKey, ...shape(unit) })),
      damage: hpBefore - target.hp,
      golemWasNotStunned: target.stunnedUntil === undefined
    };
  });
  expect(result).toEqual({
    green: [
      { golem: true, active: true, type: 'big', variant: 0, female: false, maxHp: 400 },
      { golem: true, active: true, type: 'big', variant: 1, female: false, maxHp: 400 }
    ],
    red: [
      { golem: true, active: true, asleep: false, type: 'ancient_stone_golem', variant: 0, female: false, maxHp: 400 },
      { golem: true, active: true, asleep: false, type: 'ancient_stone_golem', variant: 1, female: false, maxHp: 400 }
    ],
    damage: 40,
    golemWasNotStunned: true
  });
});

test('battle golems use desert variants when the battlefield is a desert', async ({ page }) => {
  await openBattle(page);
  const variants = await page.evaluate(() => {
    setBattleField('desert');
    battle.preset = 'neutral:ancient_stone_golem';
    const at = gx => ({ x: gx * TILE_SIZE + 15, y: 10 * TILE_SIZE + 15 });
    for (const gx of [10, 12, 30, 32]) battleTap(at(gx).x, at(gx).y);
    return {
      field: battle.field,
      green: settlers.map(unit => unit.golemDesertVariant),
      red: enemies.map(unit => unit.golemDesertVariant)
    };
  });
  expect(variants).toEqual({ field: 'desert', green: [0, 1], red: [0, 1] });
});

test('battle golems stun non-golem targets from either side', async ({ page }) => {
  await openBattle(page);
  const result = await page.evaluate(() => {
    const playerGolem = createSettler('big', 9001, 1000, 1000, { ancientStoneGolem: true });
    const enemy = createConfiguredEnemy({ x: 1020, y: 1000 }, 'raider');
    game.settlers = [playerGolem];
    game.enemies = [enemy];
    game.worldSeed.setState(1);
    performAttack(playerGolem, enemy.x, enemy.y, false, enemy);
    const greenStunned = enemy.stunnedUntil - game.pathTick;

    const player = createSettler('normal', 9002, 920, 600);
    const enemyGolem = createConfiguredEnemy({ x: 900, y: 600 }, 'ancient_stone_golem', 'big');
    game.settlers = [player];
    game.enemies = [enemyGolem];
    game.pathTick = 1;
    enemyGolem.asleep = false;
    enemyGolem.nextStrikeTick = game.pathTick;
    game.worldSeed.setState(1);
    tickEnemy(enemyGolem, 1 / 60);
    return {
      greenStunned,
      redStunned: player.stunnedUntil - game.pathTick
    };
  });
  expect(result).toEqual({ greenStunned: 120, redStunned: 120 });
});

test('a player stone golem can hit enemy golems and big units', async ({ page }) => {
  await openBattle(page);
  const result = await page.evaluate(() => {
    const playerGolem = createSettler('big', 9001, 1000, 1000, { ancientStoneGolem: true });
    Object.assign(playerGolem, { ancientStoneGolem: true, golemActive: true, weapon: 'fist', attackCooldown: 0 });
    const enemyGolem = createConfiguredEnemy({ x: 1040, y: 1000 }, 'ancient_stone_golem', 'big');
    Object.assign(enemyGolem, { ancientStoneGolem: true, golemActive: true });
    const bigSpearman = createConfiguredEnemy({ x: 1040, y: 1000 }, 'demon_brute', 'big');
    bigSpearman.weapon = 'spear';
    game.settlers = [playerGolem];
    game.enemies = [enemyGolem];
    const enemyGolemHp = enemyGolem.hp;
    performAttack(playerGolem, enemyGolem.x, enemyGolem.y, false, enemyGolem);
    game.enemies = [bigSpearman];
    bigSpearman.x = 1040; bigSpearman.y = 1000;
    const bigSpearmanHp = bigSpearman.hp;
    playerGolem.attackCooldown = 0;
    performAttack(playerGolem, bigSpearman.x, bigSpearman.y, false, bigSpearman);
    return {
      enemyGolemHit: enemyGolem.hp < enemyGolemHp,
      bigSpearmanHit: bigSpearman.hp < bigSpearmanHp
    };
  });
  expect(result).toEqual({ enemyGolemHit: true, bigSpearmanHit: true });
});

test('stone golems use golem building attack range and damage', async ({ page }) => {
  await openBattle(page);
  const result = await page.evaluate(() => {
    const enemyGolem = createConfiguredEnemy({ x: 1040, y: 1000 }, 'ancient_stone_golem', 'big');
    const playerBuildingStats = enemyBuildingAttack(getEnemyDef(enemyGolem));
    return {
      enemyGolemDamage: playerBuildingStats.damage,
      enemyGolemRange: playerBuildingStats.range,
      expectedDamage: GAME_CONFIG.ruins.golem.strikeDamage
    };
  });
  expect(result.enemyGolemDamage).toBe(result.expectedDamage);
  expect(result.enemyGolemRange).toBe(44);
});

test('a player stone golem hitting a platform archer does not also hit the platform', async ({ page }) => {
  await openBattle(page);
  const result = await page.evaluate(() => {
    const playerGolem = createSettler('big', 9001, 1000, 1000, { ancientStoneGolem: true });
    Object.assign(playerGolem, { ancientStoneGolem: true, golemActive: true, weapon: 'fist', attackCooldown: 0 });
    const archer = createConfiguredEnemy({ x: 1040, y: 1000 }, 'raider_archer');
    archer.radius = archer.visualRadius = 18;
    const platform = { x: 1040, y: 1000, side: 'red', hp: 100, maxHp: 100, type: 'watchtower', enemyCampStructure: false };
    game.settlers = [playerGolem];
    game.enemies = [archer];
    game.buildings = [platform];
    const platformHp = platform.hp;
    performAttack(playerGolem, archer.x, archer.y, false, archer);
    return { archerHit: archer.hp < archer.maxHp, platformHit: platform.hp < platformHp };
  });
  expect(result).toEqual({ archerHit: true, platformHit: false });
});

test('a battle golem has the same rendered height on either side', async ({ page }) => {
  await openBattle(page);
  const result = await page.evaluate(() => {
    battle.preset = 'neutral:ancient_stone_golem';
    battleTap(10 * TILE_SIZE + 15, 10 * TILE_SIZE + 15);
    battleTap(30 * TILE_SIZE + 15, 10 * TILE_SIZE + 15);
    const player = settlers[0], enemy = enemies[0];
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 160;
    const target = canvas.getContext('2d');
    const previousContext = drawingOn(target);
    const previousPictures = unitPictures.on;
    const previousCamera = { x: camera.x, y: camera.y, zoom: camera.zoom };
    const healthBars = [];
    const originalFillRect = target.fillRect.bind(target);
    target.fillRect = function (x, y, width, height) {
      if (width === 30 && height === 4) healthBars.push({ x, y, width, height });
      return originalFillRect(x, y, width, height);
    };
    unitPictures.on = false;
    camera.x = WORLD_WIDTH / 2;
    camera.y = WORLD_HEIGHT / 2;
    camera.zoom = 1;
    const height = (unit, draw) => {
      target.setTransform(1, 0, 0, 1, 0, 0);
      target.clearRect(0, 0, canvas.width, canvas.height);
      camera.x = unit.x;
      camera.y = unit.y;
      target.setTransform(1, 0, 0, 1, 80 - unit.x, 80 - unit.y);
      draw(unit);
      const pixels = target.getImageData(0, 0, canvas.width, canvas.height).data;
      let top = canvas.height, bottom = -1;
      for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++) {
        if (pixels[(y * canvas.width + x) * 4 + 3]) { top = Math.min(top, y); bottom = Math.max(bottom, y); }
      }
      return bottom - top + 1;
    };
    try {
      const playerHeight = height(player, unit => drawSettlers(unit));
      const playerBar = healthBars.find(bar => Math.abs(bar.x - (player.x - 15)) < 1);
      healthBars.length = 0;
      const enemyHeight = height(enemy, drawEnemy);
      const enemyBar = healthBars.find(bar => Math.abs(bar.x - (enemy.x - 15)) < 1);
      return {
        player: playerHeight,
        enemy: enemyHeight,
        healthBars: {
          player: {
            x: playerBar.x - player.x,
            y: playerBar.y - (player.y - (player.visualRadius || player.radius) * 1.45 - 6),
            width: playerBar.width, height: playerBar.height
          },
          enemy: {
            x: enemyBar.x - enemy.x,
            y: enemyBar.y - (enemy.y - (enemy.visualRadius || enemy.radius) * 1.45 - 6),
            width: enemyBar.width, height: enemyBar.height
          }
        }
      };
    } finally {
      target.fillRect = originalFillRect;
      camera.x = previousCamera.x;
      camera.y = previousCamera.y;
      camera.zoom = previousCamera.zoom;
      unitPictures.on = previousPictures;
      drawingOn(previousContext);
    }
  });
  expect(Math.abs(result.player - result.enemy)).toBeLessThanOrEqual(2);
  expect(result.healthBars.player).toMatchObject({ width: 30, height: 4 });
  expect(result.healthBars.enemy).toEqual(result.healthBars.player);
});

test('a battle has no commander unless the player gives a banner (#279)', async ({ page }) => {
  await openBattle(page);
  const r = await page.evaluate(() => {
    const at = (gx, gy) => ({ x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 });
    battle.preset = 'humans:sword';
    for (const gy of [8, 10, 12, 14, 16, 18]) battleTap(at(10, gy).x, at(10, gy).y);
    battle.preset = 'humans:sword';
    for (const gy of [8, 10, 12, 14, 16, 18]) battleTap(at(30, gy).x, at(30, gy).y);
    const auto = { green: settlers.filter(s => s.banner).length, red: enemies.filter(en => en.captain).length };
    battle.banner = true;
    battle.category = 'units'; battle.preset = 'humans:sword'; battleTap(at(12, 18).x, at(12, 18).y);
    battle.category = 'units'; battle.preset = 'humans:sword'; battleTap(at(28, 18).x, at(28, 18).y);
    const given = { green: settlers.filter(s => s.banner).length, red: enemies.filter(en => en.captain).length };
    const own = settlers.find(s => s.banner), foe = enemies.find(en => en.captain);
    battle.banner = false;
    battle.category = 'units'; battle.preset = 'humans:sword'; battleTap(at(14, 18).x, at(14, 18).y);
    const after = { green: settlers.filter(s => s.banner).length, red: enemies.filter(en => en.captain).length };
    return { auto, given, after, ownRole: own && own.role, ownType: own && own.type, foeType: foe && foe.type, foeKey: foe && foe.enemyKey,
      entries: battle.lineup.filter(e => e.banner).length };
  });
  expect(r).toEqual({ auto: { green: 0, red: 0 }, given: { green: 1, red: 1 }, after: { green: 1, red: 1 },
    ownRole: 'soldier', ownType: 'normal', foeType: 'normal', foeKey: 'raider', entries: 2 });
});

test('a banner makes a big enemy a captain too', async ({ page }) => {
  await openBattle(page);
  const result = await page.evaluate(() => {
    battle.lineup = [];
    battle.category = 'units';
    battle.preset = 'humans:sword';
    battle.big = true;
    battle.banner = true;
    const x = 28 * TILE_SIZE + 15, y = 12 * TILE_SIZE + 15;
    battleTap(x, y);
    const captain = enemies[0];
    return {
      type: captain?.type,
      captain: captain?.captain,
      entryHasBanner: battle.lineup[0]?.banner
    };
  });
  expect(result).toEqual({ type: 'big', captain: true, entryHasBanner: true });
});

test('the battle settings pick the field: a glade, desert, or savanna, and the line-up stays (#279)', async ({ page }) => {
  await openBattle(page);
  await page.evaluate(() => {
    const at = (gx, gy) => ({ x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 });
    battle.preset = 'humans:sword'; battleTap(at(10, 10).x, at(10, 10).y);
  });
  await page.click('[data-dock="battle-settings"]');
  await page.click('[data-sheet="battle-settings"] [data-battle-field="desert"]');
  const desert = await page.evaluate(() => ({ field: battle.field, sand: desertTiles.length, savanna: savannaTiles.length, total: COLS * ROWS, units: settlers.length }));
  await expect(page.locator('[data-sheet="battle-settings"] [data-battle-field="desert"]')).toHaveClass(/on/);
  expect(desert).toEqual({ field: 'desert', sand: 40 * 26, savanna: 0, total: 40 * 26, units: 1 });
  await page.click('[data-sheet="battle-settings"] [data-battle-field="savanna"]');
  const savanna = await page.evaluate(() => ({ field: battle.field, sand: desertTiles.length, savanna: savannaTiles.length, units: settlers.length }));
  await expect(page.locator('[data-sheet="battle-settings"] [data-battle-field="savanna"]')).toHaveClass(/on/);
  expect(savanna).toEqual({ field: 'savanna', sand: 0, savanna: 40 * 26, units: 1 });
  await page.click('[data-sheet="battle-settings"] [data-battle-field="glade"]');
  const glade = await page.evaluate(() => ({ field: battle.field, sand: desertTiles.length, savanna: savannaTiles.length, units: settlers.length }));
  expect(glade).toEqual({ field: 'glade', sand: 0, savanna: 0, units: 1 });
});

test('small battlefield side and center zones are symmetric', async ({ page }) => {
  await openBattle(page, 'small');
  const result = await page.evaluate(() => {
    const enc = getEncirclementZone();
    const core = getCoreZone();
    battle.layout = 'encirclement';
    const encLeft = battleSide(enc.left - 1);
    const encCenter = battleSide(game.WORLD_WIDTH / 2);
    const encRight = battleSide(enc.right);
    battle.layout = 'core';
    const coreTop = battleSide(game.WORLD_WIDTH / 2, core.top - 1);
    const coreCenter = battleSide(game.WORLD_WIDTH / 2, game.WORLD_HEIGHT / 2);
    const coreBottom = battleSide(game.WORLD_WIDTH / 2, core.bottom);
    return {
      enc: [enc.left, enc.right, encLeft, encCenter, encRight, game.WORLD_WIDTH / 2],
      core: [core.top, core.bottom, coreTop, coreCenter, coreBottom, game.WORLD_HEIGHT / 2]
    };
  });
  expect(result.enc[0] + (result.enc[1] - result.enc[0]) / 2).toBe(result.enc[5]);
  expect(result.enc.slice(2, 5)).toEqual(['red', 'green', 'red']);
  expect(result.core[0] + (result.core[1] - result.core[0]) / 2).toBe(result.core[5]);
  expect(result.core.slice(2, 5)).toEqual(['red', 'green', 'red']);
  expect(result.enc[1] - result.enc[0]).toBeGreaterThan(0);
  expect(result.core[1] - result.core[0]).toBeGreaterThan(0);
});

test('the unit preview never spawns an enemy at the top-left of a battlefield layout', async ({ page }) => {
  const errors = await openBattle(page);
  await page.click('[data-dock="battle-settings"]');
  for (const layout of ['encirclement', 'core', 'classic']) {
    await page.click(`[data-sheet="battle-settings"] [data-battle-layout="${layout}"]`);
    await page.waitForTimeout(100);
  }
  await page.click('[data-dock="battle-settings"]');
  await page.click('[data-battle-category="units"]');
  await page.waitForTimeout(100);
  const result = await page.evaluate(() => ({
    settlers: settlers.length,
    enemies: enemies.length,
    lineup: battle.lineup.length,
    layout: battle.layout
  }));
  expect(result).toEqual({ settlers: 0, enemies: 0, lineup: 0, layout: 'classic' });
  expect(errors).toEqual([]);
});

test('ten taps on the battlefield heading activate the connected Backrooms maze without saving it', async ({ page }) => {
  await openBattle(page, 'small');
  await page.click('[data-dock="battle-settings"]');
  await expect(page.locator('[data-sheet="battle-settings"] [data-battle-field="backrooms"]')).toHaveCount(0);
  await page.click('[data-sheet="battle-settings"] [data-battle-field="desert"]');
  const beforeActivation = await page.evaluate(() => {
    battle.category = 'units';
    battle.preset = 'humans:club';
    battleTap(10 * TILE_SIZE + 15, 10 * TILE_SIZE + 15);
    battle.category = 'buildings';
    battle.building = 'wall_wood';
    battleTap(11 * TILE_SIZE + 15, 10 * TILE_SIZE + 15);
    return battle.lineup.length;
  });
  expect(beforeActivation).toBe(2);
  for (let click = 0; click < 9; click++) await page.click('[data-battle-secret-trigger]');
  expect(await page.evaluate(() => battle.field)).not.toBe('backrooms');
  const epochBeforeBackrooms = await page.evaluate(() => worldEpoch());
  await page.click('[data-battle-secret-trigger]');
  const epochAfterBackrooms = await page.evaluate(() => worldEpoch());
  const maze = await page.evaluate(() => {
    const walls = buildings.filter(building => building.battleMazeWall);
    const columns = Math.floor((game.COLS - 6) / 3) + 1;
    const rows = Math.floor((game.ROWS - 6) / 3) + 1;
    const roomXs = Array.from({ length: columns }, (_, cx) => 2 + cx * 3);
    const roomYs = Array.from({ length: rows }, (_, cy) => 2 + cy * 3);
    roomXs[columns - 1] = game.COLS - BORDER_MARGIN - 2;
    roomYs[rows - 1] = game.ROWS - BORDER_MARGIN - 2;
    const room = (cx, cy) => ({ x: roomXs[cx], y: roomYs[cy] });
    const startRoom = room(0, 0), finishRoom = room(columns - 1, rows - 1);
    const start = { x: startRoom.x * TILE_SIZE + 15, y: startRoom.y * TILE_SIZE + 15 };
    const finish = { x: finishRoom.x * TILE_SIZE + 15, y: finishRoom.y * TILE_SIZE + 15 };
    const playerPath = findPathAStar(start.x, start.y, finish.x, finish.y);
    const enemyPath = findPathAStar(start.x, start.y, finish.x, finish.y, true);
    const before = walls.length;
    // (looked at before the taps below: the second one puts a wall on the open floor)
    const lineupCleared = battle.lineup.length === 0 && settlers.length === 0 && enemies.length === 0;
    const wallKeys = new Set(walls.map(building => `${getGridPos(building.x, building.y).gx},${getGridPos(building.x, building.y).gy}`));
    const wallMasksComplete = walls.every(building => {
      const { gx, gy } = getGridPos(building.x, building.y);
      return Boolean(building.battleMazeMask & 1) === wallKeys.has(`${gx},${gy - 1}`) &&
        Boolean(building.battleMazeMask & 2) === wallKeys.has(`${gx + 1},${gy}`) &&
        Boolean(building.battleMazeMask & 4) === wallKeys.has(`${gx},${gy + 1}`) &&
        Boolean(building.battleMazeMask & 8) === wallKeys.has(`${gx - 1},${gy}`);
    });
    const middleRoom = Math.ceil(columns / 2);
    const crossingX = room(middleRoom - 1, 0).x + 2;
    const crossings = roomYs
      .filter(y => !wallKeys.has(`${crossingX},${y}`) && !wallKeys.has(`${crossingX + 1},${y}`) &&
        !wallKeys.has(`${crossingX},${y + 1}`) && !wallKeys.has(`${crossingX + 1},${y + 1}`)).length;
    const playableEdgeFilled = [finishRoom.x, finishRoom.x + 1].every(x =>
      [finishRoom.y, finishRoom.y + 1].every(y => !wallKeys.has(`${x},${y}`)));
    const internalPassages = (firstColumn, lastColumn) => {
      let edges = 0;
      for (let cy = 0; cy < rows; cy++) {
        for (let cx = firstColumn; cx <= lastColumn; cx++) {
          const { x, y } = room(cx, cy);
          if (cx < lastColumn && !wallKeys.has(`${x + 2},${y}`) && !wallKeys.has(`${x + 2},${y + 1}`)) edges++;
          if (cy < rows - 1 && !wallKeys.has(`${x},${y + 2}`) && !wallKeys.has(`${x + 1},${y + 2}`)) edges++;
        }
      }
      return edges - ((lastColumn - firstColumn + 1) * rows - 1);
    };
    const leftPassages = internalPassages(0, middleRoom - 1);
    const rightPassages = internalPassages(middleRoom, columns - 1);
    const internalPassagesInRange = leftPassages >= 0 && leftPassages <= 3 && rightPassages >= 0 && rightPassages <= 3;
    const isolatedWallTiles = [...wallKeys].filter(key => {
      const [gx, gy] = key.split(',').map(Number);
      return gx > 0 && gy > 0 && gx < game.COLS - 1 && gy < game.ROWS - 1 &&
        [[0, -1], [1, 0], [0, 1], [-1, 0]].every(([dx, dy]) => !wallKeys.has(`${gx + dx},${gy + dy}`));
    }).length;
    const firstLayout = [...wallKeys].sort().join(';');
    const wall = walls.find(building => {
      const { gx, gy } = getGridPos(building.x, building.y);
      return !isBorderZone(gx, gy);
    });
    battleTap(wall.x, wall.y);
    const placementRejected = battle.lineup.length === 0;
    battle.category = 'units';
    const wallObjectsBeforePlacement = new Set(walls);
    const buildingListBeforePlacement = game.buildings;
    battleTap(start.x, start.y);
    const wallsReusedAfterPlacement = buildings.filter(building => building.battleMazeWall).every(building => wallObjectsBeforePlacement.has(building));
    const buildingListReusedAfterPlacement = game.buildings === buildingListBeforePlacement;
    const guardedWall = buildings.find(building => building.battleMazeWall && !isBorderZone(getGridPos(building.x, building.y).gx, getGridPos(building.x, building.y).gy));
    const hpBeforeEnemy = guardedWall.hp;
    const enemy = createConfiguredEnemy({ x: guardedWall.x - 25, y: guardedWall.y }, 'raider');
    enemy.speed = 0;
    enemy.isBlockedPath = true;
    const defender = window.sim.helpers.makeSettler(999, guardedWall.x + 25, guardedWall.y, {});
    game.enemies = [enemy];
    game.settlers = [defender];
    tickEnemy(enemy, 1 / 60);
    const wallUnaffectedByEnemy = guardedWall.hp === hpBeforeEnemy;
    return {
      field: battle.field,
      size: [game.COLS, game.ROWS],
      resources: [trees.length, cacti.length, boulders.length, grassList.length, berryBushes.length, sticks.length, pebbles.length, logs.length,
        ironOres.length, coalOres.length, boars.length, naturalRocks.length, waterTiles.length, farmPlots.length, desertTiles.length, savannaTiles.length, beachTiles.length],
      terrainIndex: (() => {
        const index = getTileIndex();
        return [index.trees.size, index.cacti.size, index.boulders.size, index.ores.size, index.rocks.size, index.water.size];
      })(),
      lineupCleared,
      savedChoice: loadData('battle-choices', null)?.field,
      walls: before,
      wallsAfterReset: buildings.filter(building => building.battleMazeWall).length,
      wallMasksComplete,
      wallsReusedAfterPlacement,
      buildingListReusedAfterPlacement,
      placementRejected,
      crossings,
      playableEdgeFilled,
      playerCanNavigate: playerPath.path.length > 0 && !playerPath.isBlockedPath,
      enemyCanNavigate: enemyPath.path.length > 0 && !enemyPath.isBlockedPath,
      wallUnaffectedByEnemy,
      leftPassages,
      rightPassages,
      internalPassagesInRange,
      isolatedWallTiles,
      firstLayout,
      secondLayoutDiffers: (() => {
        setBattleField('glade');
        activateBattleBackrooms();
        const differs = [...new Set(buildings.filter(building => building.battleMazeWall).map(building => {
          const { gx, gy } = getGridPos(building.x, building.y);
          return `${gx},${gy}`;
        }))].sort().join(';') !== firstLayout;
        setBattleField('desert');
        return differs;
      })()
    };
  });
  expect(maze.field).toBe('backrooms');
  expect(epochAfterBackrooms).toBeGreaterThan(epochBeforeBackrooms);
  expect(maze.size).toEqual([20, 13]);
  expect(maze.resources).toEqual(Array(17).fill(0));
  expect(maze.terrainIndex).toEqual([0, 0, 0, 0, 0, 0]);
  expect(maze.lineupCleared).toBe(true);
  expect(maze.savedChoice).toBe('desert');
  expect(maze.walls).toBeGreaterThan(100);
  expect(maze.wallsAfterReset).toBe(maze.walls);
  expect(maze.wallMasksComplete).toBe(true);
  expect(maze.wallsReusedAfterPlacement).toBe(true);
  expect(maze.buildingListReusedAfterPlacement).toBe(true);
  expect(maze.placementRejected).toBe(true);
  expect(maze.crossings).toBeGreaterThanOrEqual(2);
  expect(maze.crossings).toBeLessThanOrEqual(4);
  expect(maze.playableEdgeFilled).toBe(true);
  expect(maze.secondLayoutDiffers).toBe(true);
  expect(maze.playerCanNavigate).toBe(true);
  expect(maze.enemyCanNavigate).toBe(true);
  expect(maze.wallUnaffectedByEnemy).toBe(true);
  expect(maze.internalPassagesInRange).toBe(true);
  expect(maze.isolatedWallTiles).toBe(0);
  await page.evaluate(() => leaveBattleMode());
  expect(await page.evaluate(() => battle.field)).not.toBe('backrooms');
  expect(await page.evaluate(() => loadData('battle-choices', null)?.field)).toBe('desert');
});

test('the desert field keeps the midline and the green and red halves of the glade (#279)', async ({ page }) => {
  await openBattle(page);
  const r = await page.evaluate(() => {
    setBattleField('desert');
    // (The zoom-out limit no longer shows the whole map; pan left so its outer border is on-screen.)
    camera.x = game.WORLD_WIDTH / 4;
    const frames = () => { for (let i = 0; i < 24; i++) render(); }; // (#322: the terrain's pictures are painted a piece or two a frame)
    frames();
    const x = Math.round(canvas.width / 2 + (game.WORLD_WIDTH / 2 - camera.x) * getViewScale()), y = Math.floor(canvas.height / 2);
    // (With the zoom-out limit the map edge can be off-screen; sample the sand just past its red border instead.)
    const outsideWorldX = BORDER_MARGIN * TILE_SIZE - 30;
    const outsideX = Math.round(x + (outsideWorldX - camera.x) * getViewScale());
    const sample = (px, py) => [...ctx.getImageData(px, py, 1, 1).data];
    const on = { line: sample(x, y), left: sample(x - 200, y), right: sample(x + 200, y), outside: sample(outsideX, y) };
    const phase = battle.phase;
    battle.phase = 'fight'; // the same frame without the placing overlay
    frames();
    const off = { line: sample(x, y), left: sample(x - 200, y), right: sample(x + 200, y), outside: sample(outsideX, y) };
    battle.phase = phase;
    frames();
    return { on, off };
  });
  // the white midline is drawn over the sand
  expect(r.on.line[2] - r.off.line[2]).toBeGreaterThan(20);
  // the left half is tinted green, the right red
  expect((r.on.left[1] - r.off.left[1]) - (r.on.left[0] - r.off.left[0])).toBeGreaterThan(3);
  expect((r.on.right[0] - r.off.right[0]) - (r.on.right[1] - r.off.right[1])).toBeGreaterThan(3);
  // and beyond the red line the sand goes on, not the dark green border of the other modes
  expect(r.on.outside[0]).toBeGreaterThan(150);
});

test('a pet keeps its id and a ghost hovers where it was placed in a battle, not in the empty town hall (#314)', async ({ page }) => {
  await openBattle(page);
  const r = await page.evaluate(() => {
    const at = (gx, gy) => ({ x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 });
    battle.preset = 'humans:pet'; battleTap(at(10, 10).x, at(10, 10).y);
    const dog0 = settlers.find(s => s.type === 'dog').id;
    battle.preset = 'humans:sword'; battleTap(at(34, 20).x, at(34, 20).y);
    const dog1 = settlers.find(s => s.type === 'dog').id;
    battle.category = 'units'; battle.preset = 'undead:pet'; battleTap(at(8, 8).x, at(8, 8).y);
    const ghost = settlers.find(s => s.type === 'ghost'), spot = at(8, 8);
    startBattleFight();
    for (let f = 0; f < 120; f++) update(1 / 60);
    return { sameId: dog0 === dog1, away: Math.hypot(ghost.x - spot.x, ghost.y - spot.y), phase: battle.phase };
  });
  expect(r.sameId).toBe(true);
  expect(r.phase).toBe('fight');
  expect(r.away).toBeLessThan(40); // (it hovers a little way off its spot)
});

test('an enemy pet is the player\'s own and leaves its own body in a battle too (#314)', async ({ page }) => {
  await openBattle(page);
  const r = await page.evaluate(() => {
    setBattleDifficulty('hard');
    const at = (gx, gy) => ({ x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 });
    battle.preset = 'humans:pet'; battleTap(at(12, 12).x, at(12, 12).y);
    battle.preset = 'humans:pet'; battleTap(at(30, 12).x, at(30, 12).y);
    const own = settlers.find(s => s.type === 'dog'), foe = enemies.find(e => e.enemyKey === 'raider_dog');
    const side = p => ({ hp: p.maxHp, speed: p.speed, radius: p.radius, visualRadius: p.visualRadius });
    addCorpse(own, 'settler', own.type);
    addCorpse(foe, 'enemy', foe.enemyKey);
    return { own: side(own), foe: side(foe), bodies: corpses.map(c => [c.side, c.pet, c.radius]) };
  });
  expect(r.foe).toEqual(r.own);
  expect(r.bodies).toEqual([['settler', 'dog', r.own.visualRadius], ['enemy', 'dog', r.own.visualRadius]]);
});

test('a fight can be cancelled back to the line-up; a unit can be possessed in it; arrows never run out (#166)', async ({ page }) => {
  await openBattle(page);
  const r = await page.evaluate(() => {
    const at = (gx, gy) => ({ x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 });
    battle.preset = 'humans:bow'; battleTap(at(12, 12).x, at(12, 12).y);
    battle.preset = 'humans:sword'; battleTap(at(25, 12).x, at(25, 12).y);
    selectedSettler = settlers[0]; switchPossession(); // (#326: the selected one, from its card)
    const possessedInSetup = !!getPossessed();
    startBattleFight();
    enemies[0].hp = enemies[0].maxHp = 1e5; // a long fight (the line-up's own raider comes back on cancel)
    selectedSettler = settlers[0]; switchPossession();
    const possessedInFight = !!getPossessed();
    const archer = settlers[0];
    archer.hp = archer.maxHp = 1e5; // (the raider reaches it in four seconds; it must live to cancel)
    const arrows0 = archer.arrows;
    settlers.forEach(s => { s.isPossessed = false; });
    for (let f = 0; f < 240; f++) update(1 / 60);
    const shot = projectiles.length > 0 || enemies[0].hp < enemies[0].maxHp;
    const arrowsKept = archer.arrows === arrows0;
    cancelBattleFight();
    return { possessedInSetup, possessedInFight, shot, arrowsKept, phase: battle.phase,
      backInPlace: settlers.length === 1 && settlers[0].x === at(12, 12).x && enemies[0].hp === enemies[0].maxHp && enemies[0].maxHp < 1e5 };
  });
  expect(r).toEqual({ possessedInSetup: false, possessedInFight: true, shot: true, arrowsKept: true, phase: 'setup', backInPlace: true });
});

test('armour, shield and buildings on either side; a side cleared (#142)', async ({ page }) => {
  await openBattle(page);
  const r = await page.evaluate(() => {
    const at = (gx, gy) => ({ x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 });
    battle.armor = true; battle.shield = true;
    battle.preset = 'humans:sword'; battleTap(at(8, 8).x, at(8, 8).y);
    battle.preset = 'humans:bow'; battleTap(at(8, 10).x, at(8, 10).y);           // an archer gets no shield
    battle.preset = 'humans:sword'; battleTap(at(30, 8).x, at(30, 8).y);
    battle.category = 'buildings'; battle.building = 'wall_stone';
    battleTap(at(12, 8).x, at(12, 8).y); battleTap(at(26, 8).x, at(26, 8).y);
    const sword = settlers.find(s => s.weapon === 'sword'), bow = settlers.find(s => s.weapon === 'bow');
    const out = {
      sword: { armor: sword.armor, shield: !!sword.shield, hp: sword.maxHp }, bowShield: !!bow.shield,
      raider: { weapon: enemies[0].weapon, hp: enemies[0].maxHp, armor: enemies[0].armor, shield: !!enemies[0].shield },
      walls: buildings.filter(b => b.type === 'wall_stone').length
    };
    clearBattleSide('green');
    out.afterClearGreen = { settlers: settlers.length, enemies: enemies.length, walls: buildings.length };
    return out;
  });
  expect(r).toEqual({
    sword: { armor: 'iron', shield: true, hp: 150 }, bowShield: false,
    raider: { weapon: 'sword', hp: 125, armor: 'iron', shield: true }, // (armour and a shield for the enemy too, #279; 100 x 0.75 + 50)
    walls: 2,
    afterClearGreen: { settlers: 0, enemies: 1, walls: 1 }
  });
});

test('Fight runs until one side is left, shows the winner, then brings the line-up back (#38)', async ({ page }) => {
  await openBattle(page);
  const r = await page.evaluate(() => {
    const at = (gx, gy) => ({ x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 });
    // three iron swords against one savage: green should win
    battle.preset = 'humans:iron_sword';
    for (const gy of [9, 11, 13]) battleTap(at(17, gy).x, at(17, gy).y);
    battle.preset = 'humans:club'; battleTap(at(22, 11).x, at(22, 11).y);
    const before = { x: settlers[0].x, y: settlers[0].y };
    update(1 / 60); // placing: nobody moves yet
    const stillDuringSetup = settlers[0].x === before.x && settlers[0].y === before.y;
    startBattleFight();
    let seconds = 0;
    while (battle.phase === 'fight' && seconds < 60) { update(1 / 60); seconds += 1 / 60; }
    const winner = battle.winner, phase = battle.phase;
    for (let f = 0; f < 60 * (BATTLE_RESULT_SECONDS + 0.5); f++) update(1 / 60);
    return { stillDuringSetup, winner, phase, back: battle.phase, lineup: { settlers: settlers.length, enemies: enemies.length } };
  });
  expect(r.stillDuringSetup).toBe(true);
  expect(r).toMatchObject({ winner: 'green', phase: 'result', back: 'setup', lineup: { settlers: 3, enemies: 1 } });
});

test('identical Hard duels can resolve differently between fights', async ({ page }) => {
  await openBattle(page);
  const winners = await page.evaluate(() => {
    const at = (gx, gy) => ({ x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 });
    setBattleDifficulty('hard');
    battle.preset = 'humans:club'; battleTap(at(14, 13).x, at(14, 13).y);
    battle.preset = 'humans:club'; battleTap(at(26, 13).x, at(26, 13).y);
    game.worldSeed.setState(0x12345678);
    const results = [];
    for (let fight = 0; fight < 12; fight++) {
      startBattleFight();
      let seconds = 0;
      while (battle.phase === 'fight' && seconds < 30) {
        update(1 / 60); seconds += 1 / 60;
      }
      results.push(battle.winner);
      battle.phase = 'setup';
      resetBattleUnits();
    }
    return results;
  });
  expect(new Set(winners).size).toBeGreaterThan(1);
});

test('an enemy killed before its turn cannot strike back', async ({ page }) => {
  await openBattle(page);
  const hp = await page.evaluate(() => {
    const at = (gx, gy) => ({ x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 });
    battle.preset = 'humans:iron_sword'; battleTap(at(19, 13).x, at(19, 13).y);
    battle.preset = 'humans:club'; battleTap(at(20, 13).x, at(20, 13).y);
    startBattleFight();
    const settler = settlers[0], enemy = enemies[0];
    enemy.hp = 0;
    update(1 / 60);
    return settler.hp;
  });
  expect(hp).toBe(100);
});

test('a settler panicking from a ghost leaves the battle without a corpse or loot at the border (#314)', async ({ page }) => {
  await openBattle(page);
  const r = await page.evaluate(() => {
    const at = (gx, gy) => ({ x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 });
    battle.preset = 'humans:iron_sword'; battleTap(at(2, 13).x, at(2, 13).y);
    battle.preset = 'undead:pet'; battleTap(at(30, 13).x, at(30, 13).y);
    const settler = settlers[0];
    settler.x = 150;
    enemies[0].x = 180;
    enemies[0].y = settler.y;
    const remainingEnemy = createConfiguredEnemy({ x: 1100, y: 700 }, 'raider');
    remainingEnemy.trapped = true;
    enemies.push(remainingEnemy);
    const lootBefore = loot.length;
    startBattleFight();
    let ghostScared = false;
    for (let f = 0; f < 60 * 15 && settlers.includes(settler); f++) {
      update(1 / 60);
      if (settler.ghostPanicFrom && settler.panic) ghostScared = true;
    }
    return {
      removed: !settlers.includes(settler),
      ghostScared,
      fled: settler.fled,
      corpse: corpses.some(c => c.by === settler),
      lootDropped: loot.length > lootBefore
    };
  });
  expect(r).toEqual({ removed: true, ghostScared: true, fled: true, corpse: false, lootDropped: false });
});

test('a human in Battles speaks human phrases when the player faction is undead', async ({ page }) => {
  await openBattle(page);
  const result = await page.evaluate(() => {
    setSideFaction('player', 'undead');
    const human = createSettler('normal', 1, 300, 300);
    game.settlers = [human];
    says(human, 'hired', true);
    return { phrase: human.say && human.say.text, humans: t('voice.humans.hired').split('|') };
  });
  expect(result.humans).toContain(result.phrase);
});

test('a panicking player soldier flees in Battle even when recently struck at close range', async ({ page }) => {
  await openBattle(page);
  const result = await page.evaluate(() => {
    const at = (gx, gy) => ({ x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 });
    battle.preset = 'humans:iron_sword'; battleTap(at(12, 13).x, at(12, 13).y);
    battle.preset = 'humans:club'; battleTap(at(26, 13).x, at(26, 13).y);
    startBattleFight();
    const settler = settlers[0], enemy = enemies[0];
    Object.assign(settler, { panic: true, morale: 0, lastAttacker: enemy, lastAttackedTick: game.pathTick });
    enemy.speed = 0;
    const before = Math.hypot(settler.x - enemy.x, settler.y - enemy.y);
    for (let frame = 0; frame < 30; frame++) update(1 / 60);
    return { fledFromAttacker: Math.hypot(settler.x - enemy.x, settler.y - enemy.y) > before };
  });
  expect(result.fledFromAttacker).toBe(true);
});

test('an enemy necromancer keeps behind its allies away from the opposing side in Battles', async ({ page }) => {
  await openBattle(page);
  const movement = await page.evaluate(() => {
    const necromancer = createConfiguredEnemy({ x: 820, y: 300 }, 'undead_necromancer');
    const ally = createConfiguredEnemy({ x: 780, y: 300 }, 'undead_zombie');
    const ghost = createConfiguredEnemy({ x: 600, y: 300 }, 'undead_ghost');
    game.settlers = [{ x: 450, y: 300, hp: 100 }];
    game.enemies = [necromancer, ally, ghost];
    const before = { x: necromancer.x, y: necromancer.y };
    const moved = necromancerKeepsBack(necromancer, 1 / 60);
    return { moved, x: necromancer.x, y: necromancer.y, before };
  });
  expect(movement.moved).toBe(true);
  expect(movement.x).toBe(movement.before.x);
  expect(movement.y).toBe(movement.before.y);
});

test('player and enemy medics and necromancers follow separate nearby fighters, reusing one only when needed', async ({ page }) => {
  await openBattle(page);
  const result = await page.evaluate(() => {
    const playerNecromancer = Object.assign(createSettler('zombie', 1, 300, 300), { tool: 'necro_staff' });
    const playerMedic = Object.assign(createSettler('normal', 2, 310, 300), { tool: 'medbag' });
    const extraPlayerMedic = Object.assign(createSettler('normal', 3, 320, 300), { tool: 'medbag' });
    const playerFighter1 = Object.assign(createSettler('normal', 4, 400, 300), { weapon: 'sword', role: 'soldier' });
    const playerFighter2 = Object.assign(createSettler('normal', 5, 500, 300), { weapon: 'sword', role: 'soldier' });
    game.settlers = [playerNecromancer, playerMedic, extraPlayerMedic, playerFighter1, playerFighter2];
    const enemyNecromancer = createConfiguredEnemy({ x: 1200, y: 300 }, 'undead_necromancer');
    const enemyMedic = createConfiguredEnemy({ x: 1210, y: 300 }, 'raider_medic');
    const extraEnemyNecromancer = createConfiguredEnemy({ x: 1220, y: 300 }, 'undead_necromancer');
    const enemyFighter1 = createConfiguredEnemy({ x: 1100, y: 300 }, 'raider');
    const enemyFighter2 = createConfiguredEnemy({ x: 1000, y: 300 }, 'raider');
    game.enemies = [enemyNecromancer, enemyMedic, extraEnemyNecromancer, enemyFighter1, enemyFighter2];

    playerNecromancerKeepsBack(playerNecromancer, 1 / 60);
    playerMedicKeepsBack(playerMedic, 1 / 60);
    playerMedicKeepsBack(extraPlayerMedic, 1 / 60);
    necromancerKeepsBack(enemyNecromancer, 1 / 60);
    enemyMedicKeepsBack(enemyMedic, 1 / 60);
    necromancerKeepsBack(extraEnemyNecromancer, 1 / 60);

    return {
      playerFirstTwoChooseNearestAvailable: playerNecromancer.supportAnchor === playerFighter1 && playerMedic.supportAnchor === playerFighter2,
      playerReusesOnlyAfterAllClaimed: extraPlayerMedic.supportAnchor === playerFighter1,
      enemyFirstTwoChooseNearestAvailable: enemyNecromancer.supportAnchor === enemyFighter1 && enemyMedic.supportAnchor === enemyFighter2,
      enemyReusesOnlyAfterAllClaimed: extraEnemyNecromancer.supportAnchor === enemyFighter1
    };
  });
  expect(result).toEqual({
    playerFirstTwoChooseNearestAvailable: true,
    playerReusesOnlyAfterAllClaimed: true,
    enemyFirstTwoChooseNearestAvailable: true,
    enemyReusesOnlyAfterAllClaimed: true
  });
});

test('player and enemy medics and necromancers prioritize melee fighters over closer archers', async ({ page }) => {
  await openBattle(page);
  const result = await page.evaluate(() => {
    const playerNecromancer = Object.assign(createSettler('zombie', 1, 250, 300), { tool: 'necro_staff' });
    const playerMedic = Object.assign(createSettler('normal', 2, 270, 300), { tool: 'medbag' });
    const playerArcher = Object.assign(createSettler('normal', 3, 260, 300), { weapon: 'bow', role: 'archer' });
    const playerFighter = Object.assign(createSettler('normal', 4, 450, 300), { weapon: 'sword', role: 'soldier' });
    game.settlers = [playerNecromancer, playerMedic, playerArcher, playerFighter];

    const enemyNecromancer = createConfiguredEnemy({ x: 1100, y: 300 }, 'undead_necromancer');
    const enemyMedic = createConfiguredEnemy({ x: 1080, y: 300 }, 'raider_medic');
    const enemyArcher = createConfiguredEnemy({ x: 1090, y: 300 }, 'raider_archer');
    const enemyFighter = createConfiguredEnemy({ x: 850, y: 300 }, 'raider');
    game.enemies = [enemyNecromancer, enemyMedic, enemyArcher, enemyFighter];

    playerNecromancerKeepsBack(playerNecromancer, 1 / 60);
    playerMedicKeepsBack(playerMedic, 1 / 60);
    necromancerKeepsBack(enemyNecromancer, 1 / 60);
    enemyMedicKeepsBack(enemyMedic, 1 / 60);

    return {
      playerNecromancer: playerNecromancer.supportAnchor === playerFighter,
      playerMedic: playerMedic.supportAnchor === playerArcher,
      enemyNecromancer: enemyNecromancer.supportAnchor === enemyFighter,
      enemyMedic: enemyMedic.supportAnchor === enemyArcher
    };
  });
  expect(result).toEqual({ playerNecromancer: true, playerMedic: true, enemyNecromancer: true, enemyMedic: true });
});

test('player supports stay behind advancing soldiers and enemy supports behind their own soldiers in Endless', async ({ page }) => {
  await openBattle(page);
  const result = await page.evaluate(() => {
    game.gameMode = 'endless';
    townHall.x = 500;
    townHall.y = 300;
    const playerNecromancer = Object.assign(createSettler('zombie', 1, 750, 300), { tool: 'necro_staff' });
    const playerMedic = Object.assign(createSettler('normal', 2, 750, 340), { tool: 'medbag' });
    const playerFighter = Object.assign(createSettler('normal', 3, 700, 300), { weapon: 'sword', role: 'soldier' });
    const enemyNecromancer = createConfiguredEnemy({ x: 270, y: 300 }, 'undead_necromancer');
    const enemyMedic = createConfiguredEnemy({ x: 270, y: 340 }, 'raider_medic');
    const enemyFighter = createConfiguredEnemy({ x: 300, y: 300 }, 'raider');
    game.settlers = [playerNecromancer, playerMedic, playerFighter];
    game.enemies = [enemyNecromancer, enemyMedic, enemyFighter];

    playerNecromancerKeepsBack(playerNecromancer, 1 / 60);
    playerMedicKeepsBack(playerMedic, 1 / 60);
    necromancerKeepsBack(enemyNecromancer, 1 / 60);
    enemyMedicKeepsBack(enemyMedic, 1 / 60);

    return {
      playerAnchorsForward: playerNecromancer.supportAnchor === playerFighter && playerMedic.supportAnchor === playerFighter,
      playerSupportsMoveBehind: playerNecromancer.x < 750 && playerMedic.x < 750,
      enemyAnchorsForward: enemyNecromancer.supportAnchor === enemyFighter && enemyMedic.supportAnchor === enemyFighter,
      enemySupportsMoveBehind: enemyNecromancer.x < 270 && enemyMedic.x < 270
    };
  });
  expect(result).toEqual({
    playerAnchorsForward: true,
    playerSupportsMoveBehind: true,
    enemyAnchorsForward: true,
    enemySupportsMoveBehind: true
  });
});

test('an enemy dog follows its soldiers, and advances to fight when none are left', async ({ page }) => {
  await openBattle(page);
  const movement = await page.evaluate(() => {
    townHall.x = 1200; townHall.y = 1200;
    const dog = createConfiguredEnemy({ x: 800, y: 300 }, 'raider_dog');
    const soldier = createConfiguredEnemy({ x: 1040, y: 300 }, 'raider');
    const player = { x: 300, y: 300, hp: 100, maxHp: 100, radius: 10, visualRadius: 10 };
    game.settlers = [player];
    game.enemies = [dog, soldier];
    const followingBefore = Math.hypot(dog.x - soldier.x, dog.y - soldier.y);
    tickEnemy(dog, 1 / 60);
    const followingAfter = Math.hypot(dog.x - soldier.x, dog.y - soldier.y);

    game.enemies = [dog];
    dog.x = 700; dog.y = 300; dog.petFollowing = false; dog.attackTarget = null; dog.nextStrikeTick = 0;
    const fightingBefore = Math.hypot(dog.x - player.x, dog.y - player.y);
    for (let frame = 0; frame < 30; frame++) tickEnemy(dog, 1 / 60);
    const fightingAfter = Math.hypot(dog.x - player.x, dog.y - player.y);
    return { followingCloser: followingAfter < followingBefore, fightingCloser: fightingAfter < fightingBefore };
  });
  expect(movement).toEqual({ followingCloser: true, fightingCloser: true });
});

test('a player necromancer keeps behind allies in Battles', async ({ page }) => {
  await openBattle(page);
  const movement = await page.evaluate(() => {
    const necromancer = Object.assign(createSettler('zombie', 1, 300, 300), { tool: 'necro_staff' });
    const ally = createSettler('zombie', 2, 500, 300);
    const enemy = createConfiguredEnemy({ x: 800, y: 300 }, 'raider');
    game.settlers = [necromancer, ally];
    game.enemies = [enemy];
    const before = { x: necromancer.x, y: necromancer.y };
    const moved = playerNecromancerKeepsBack(necromancer, 1 / 60);
    return { moved, x: necromancer.x, y: necromancer.y, before };
  });
  expect(movement.moved).toBe(true);
  expect(movement.x).toBeGreaterThan(movement.before.x);
  expect(movement.y).toBe(movement.before.y);
});

test('a player necromancer eases its movement while following allies', async ({ page }) => {
  await openBattle(page);
  const movement = await page.evaluate(() => {
    const necromancer = Object.assign(createSettler('zombie', 1, 300, 300), { tool: 'necro_staff', speed: 1.2 });
    const ally = createSettler('zombie', 2, 500, 300);
    const enemy = createConfiguredEnemy({ x: 1000, y: 300 }, 'raider');
    game.settlers = [necromancer, ally];
    game.enemies = [enemy];
    const steps = [];
    for (let frame = 0; frame < 8; frame++) {
      ally.x += 0.25;
      const before = { x: necromancer.x, y: necromancer.y };
      playerNecromancerKeepsBack(necromancer, 1 / 60);
      steps.push(Math.hypot(necromancer.x - before.x, necromancer.y - before.y));
    }
    return { eased: !!necromancer.moveVx || !!necromancer.moveVy, increasing: steps[1] > steps[0] };
  });
  expect(movement).toEqual({ eased: true, increasing: true });
});

test('a player necromancer walks to a wounded ally and heals instead of repositioning behind the group', async ({ page }) => {
  await openBattle(page);
  const result = await page.evaluate(() => {
    const necromancer = Object.assign(createSettler('zombie', 1, 650, 300), { tool: 'necro_staff' });
    const patient = createSettler('zombie', 2, 500, 300);
    const ally = createSettler('zombie', 3, 800, 300);
    const enemy = createConfiguredEnemy({ x: 300, y: 300 }, 'raider');
    patient.hp -= 20;
    game.settlers = [necromancer, patient, ally];
    game.enemies = [enemy];
    const before = { x: necromancer.x, hp: patient.hp };
    for (let frame = 0; frame < 600 && patient.hp < patient.maxHp; frame++) {
      necromancy(necromancer, createSettlerTick(1 / 60));
    }
    return {
      approachedPatient: necromancer.x < before.x,
      healed: patient.hp > before.hp,
      fullyHealed: patient.hp === patient.maxHp
    };
  });
  expect(result).toEqual({ approachedPatient: true, healed: true, fullyHealed: true });
});

test('a second player necromancer heals an already assigned wounded ally instead of fighting', async ({ page }) => {
  await openBattle(page);
  const result = await page.evaluate(() => {
    const first = Object.assign(createSettler('zombie', 1, 650, 300), { tool: 'necro_staff' });
    const second = Object.assign(createSettler('zombie', 2, 650, 340), { tool: 'necro_staff' });
    const patient = createSettler('zombie', 3, 500, 300);
    const enemy = createConfiguredEnemy({ x: 620, y: 300 }, 'raider');
    patient.hp -= 20;
    game.settlers = [first, second, patient];
    game.enemies = [enemy];
    tickSettlers(1 / 60);
    return {
      firstHeals: first.workKind === 'heal' || first.healTarget === patient,
      secondHeals: second.workKind === 'heal' || second.healTarget === patient,
      secondAttacks: second.attackTarget === enemy || second.fightTarget === enemy
    };
  });
  expect(result).toEqual({ firstHeals: true, secondHeals: true, secondAttacks: false });
});

test('a player necromancer heals another wounded necromancer in Battles', async ({ page }) => {
  await openBattle(page);
  const result = await page.evaluate(() => {
    const healer = Object.assign(createSettler('zombie', 1, 650, 300), { tool: 'necro_staff' });
    const patient = Object.assign(createSettler('zombie', 2, 680, 300), { tool: 'necro_staff' });
    const enemy = createConfiguredEnemy({ x: 700, y: 300 }, 'raider');
    patient.hp -= 20;
    game.settlers = [healer, patient];
    game.enemies = [enemy];
    const before = patient.hp;
    tickSettlers(1 / 60);
    return { healed: patient.hp > before, assignedPatient: healer.healTarget === patient, working: healer.working > 0 };
  });
  expect(result).toEqual({ healed: true, assignedPatient: true, working: true });
});

test('a medic keeps behind armed allies in Battles', async ({ page }) => {
  await openBattle(page);
  const movement = await page.evaluate(() => {
    const medic = Object.assign(createSettler('zombie', 1, 300, 300), { role: 'worker', weapon: 'fist', tool: 'medbag' });
    const ally = createSettler('zombie', 2, 500, 300);
    ally.weapon = 'sword';
    const enemy = createConfiguredEnemy({ x: 800, y: 300 }, 'raider');
    game.settlers = [medic, ally];
    game.enemies = [enemy];
    const before = { x: medic.x, y: medic.y };
    const moved = playerMedicKeepsBack(medic, 1 / 60);
    return { moved, x: medic.x, y: medic.y, before };
  });
  expect(movement.moved).toBe(true);
  expect(movement.x).toBeGreaterThan(movement.before.x);
});

test('a medic follows allies smoothly while an enemy is close', async ({ page }) => {
  await openBattle(page);
  const movement = await page.evaluate(() => {
    const medic = Object.assign(createSettler('zombie', 1, 300, 300), { role: 'worker', weapon: 'fist', tool: 'medbag', speed: 1.2 });
    const ally = Object.assign(createSettler('zombie', 2, 500, 300), { weapon: 'sword', role: 'soldier' });
    const enemy = createConfiguredEnemy({ x: 340, y: 300 }, 'raider');
    game.settlers = [medic, ally];
    game.enemies = [enemy];
    const steps = [];
    for (let frame = 0; frame < 8; frame++) {
      ally.x += 0.25;
      const before = { x: medic.x, y: medic.y };
      playerMedicKeepsBack(medic, 1 / 60);
      steps.push(Math.hypot(medic.x - before.x, medic.y - before.y));
    }
    return { eased: !!medic.moveVx || !!medic.moveVy, increasing: steps[1] > steps[0] };
  });
  expect(movement).toEqual({ eased: true, increasing: true });
});

test('a medic stays behind its allies instead of attacking the enemy that hit its healed patient', async ({ page }) => {
  await openBattle(page);
  const result = await page.evaluate(() => {
    const medic = Object.assign(createSettler('zombie', 1, 300, 300), { role: 'worker', weapon: 'fist', tool: 'medbag' });
    const patient = Object.assign(createSettler('zombie', 2, 500, 300), { weapon: 'sword', role: 'soldier', hp: 100 });
    const enemy = createConfiguredEnemy({ x: 340, y: 300 }, 'raider');
    patient.lastAttacker = enemy;
    patient.lastAttackedTick = game.pathTick;
    game.settlers = [medic, patient];
    game.enemies = [enemy];
    const before = medic.x;
    tickSettlers(1 / 60);
    return {
      movedBehindAlly: medic.x > before,
      targetsAttacker: medic.attackTarget === enemy || medic.fightTarget === enemy,
      targetsHealedPatient: patient.hp === patient.maxHp
    };
  });
  expect(result).toEqual({ movedBehindAlly: true, targetsAttacker: false, targetsHealedPatient: true });
});

test('a player medic heals from the configured 30-unit range', async ({ page }) => {
  await openBattle(page);
  const result = await page.evaluate(() => {
    setSideFaction('player', 'humans');
    const medic = Object.assign(createSettler('normal', 1, 300, 300), { role: 'worker', weapon: 'fist', tool: 'medbag' });
    const patient = Object.assign(createSettler('normal', 2, 339, 300), { weapon: 'sword', role: 'soldier', hp: 80 });
    const enemy = createConfiguredEnemy({ x: 900, y: 300 }, 'raider');
    game.settlers = [medic, patient];
    game.enemies = [enemy];
    startBattleFight();
    const before = patient.hp;
    for (let frame = 0; frame < 100 && patient.hp === before; frame++) {
      treatWounded(medic, createSettlerTick(1 / 60));
    }
    return { healed: patient.hp > before, range: GAME_CONFIG.medic.range };
  });
  expect(result).toEqual({ healed: true, range: 30 });
});

test('an enemy necromancer heals an injured ally instead of fighting a nearby settler', async ({ page }) => {
  await openBattle(page);
  const result = await page.evaluate(() => {
    const necromancer = createConfiguredEnemy({ x: 800, y: 300 }, 'undead_necromancer');
    const ally = createConfiguredEnemy({ x: 900, y: 300 }, 'undead_zombie');
    const settler = createSettler('zombie', 1, 810, 300);
    ally.hp -= 20;
    game.settlers = [settler];
    game.enemies = [necromancer, ally];
    const before = { hp: ally.hp, x: necromancer.x, y: necromancer.y };
    for (let frame = 0; frame < 240 && ally.hp < ally.maxHp; frame++) tickEnemy(necromancer, 1 / 60);
    return {
      healed: ally.hp > before.hp,
      moved: necromancer.x !== before.x || necromancer.y !== before.y,
      target: necromancer.attackTarget,
      workKind: necromancer.workKind,
      treatedAt: ally.treatedAt
    };
  });
  expect(result).toMatchObject({ healed: true, moved: true, target: undefined });
  expect(result.workKind).not.toBe('heal');
  expect(result.treatedAt).toBeUndefined();
});

test('an enemy medic uses the player medic healing animation state', async ({ page }) => {
  await openBattle(page);
  const result = await page.evaluate(() => {
    const medic = createConfiguredEnemy({ x: 800, y: 300 }, 'raider_medic');
    const ally = createConfiguredEnemy({ x: 830, y: 300 }, 'raider');
    const settler = createSettler('zombie', 1, 600, 300);
    ally.hp -= 20;
    game.settlers = [settler];
    game.enemies = [medic, ally];
    for (let frame = 0; frame < 75; frame++) tickEnemy(medic, 1 / 60);
    return { workKind: medic.workKind, working: medic.working, treatedAt: ally.treatedAt, healed: ally.hp > ally.maxHp - 20 };
  });
  expect(result.workKind).toBe('heal');
  expect(result.working).toBeGreaterThan(0);
  expect(result.treatedAt).toBeGreaterThanOrEqual(0);
  expect(result.healed).toBe(true);
});

test('an enemy medic follows a wounded ally beyond its healing range', async ({ page }) => {
  await openBattle(page);
  const result = await page.evaluate(() => {
    const medic = createConfiguredEnemy({ x: 800, y: 300 }, 'raider_medic');
    const patient = createConfiguredEnemy({ x: 550, y: 300 }, 'raider');
    const fighter = createConfiguredEnemy({ x: 1000, y: 300 }, 'raider');
    const settler = createSettler('zombie', 1, 300, 300);
    patient.hp -= 20;
    game.settlers = [settler];
    game.enemies = [medic, patient, fighter];
    const before = medic.x;
    tickEnemy(medic, 1 / 60);
    return { movedTowardPatient: medic.x < before, assignedPatient: medic.healTarget === patient };
  });
  expect(result).toEqual({ movedTowardPatient: true, assignedPatient: true });
});

test('an enemy medic stops healing when another enemy medic has claimed the only wounded ally', async ({ page }) => {
  await openBattle(page);
  const result = await page.evaluate(() => {
    const first = createConfiguredEnemy({ x: 800, y: 300 }, 'raider_medic');
    const second = createConfiguredEnemy({ x: 800, y: 340 }, 'raider_medic');
    const patient = createConfiguredEnemy({ x: 830, y: 300 }, 'raider');
    const fighter = createConfiguredEnemy({ x: 1000, y: 300 }, 'raider');
    const settler = createSettler('zombie', 1, 500, 300);
    patient.hp -= 35;
    game.settlers = [settler];
    game.enemies = [first, second, patient, fighter];
    const before = patient.hp;
    for (let frame = 0; frame < 75; frame++) tickEnemy(first, 1 / 60);
    const afterFirst = patient.hp;
    tickEnemy(second, 1 / 60);
    return {
      firstHeals: afterFirst > before,
      secondDoesNotHeal: patient.hp === afterFirst,
      secondHasNoPatient: second.healTarget == null,
      firstHasPatient: first.healTarget === patient
    };
  });
  expect(result).toEqual({ firstHeals: true, secondDoesNotHeal: true, secondHasNoPatient: true, firstHasPatient: true });
});

test('an enemy medic keeps behind its allies after healing instead of attacking their attacker', async ({ page }) => {
  await openBattle(page);
  const result = await page.evaluate(() => {
    const medic = createConfiguredEnemy({ x: 800, y: 300 }, 'raider_medic');
    const ally = createConfiguredEnemy({ x: 1000, y: 300 }, 'raider');
    const attacker = createSettler('zombie', 1, 850, 300);
    ally.struckBy = attacker;
    ally.struckTick = game.pathTick;
    game.settlers = [attacker];
    game.enemies = [medic, ally];
    const before = medic.x;
    tickEnemy(medic, 1 / 60);
    return {
      movedBehindAlly: medic.x > before,
      targetsAttacker: medic.attackTarget === attacker || medic.struckBy === attacker
    };
  });
  expect(result).toEqual({ movedBehindAlly: true, targetsAttacker: false });
});

test('medics have unlimited herbs during Battles', async ({ page }) => {
  await openBattle(page);
  const result = await page.evaluate(() => {
    setSideFaction('player', 'humans');
    const playerMedic = Object.assign(createSettler('normal', 1, 300, 300), { role: 'worker', weapon: 'fist', tool: 'medbag', bagHerbs: 0 });
    const ally = createSettler('normal', 2, 320, 300);
    ally.weapon = 'sword';
    ally.role = 'soldier';
    ally.hp = 60;
    const enemy = createConfiguredEnemy({ x: 900, y: 300 }, 'raider');
    enemy.speed = 0;
    enemy.damage = 0;
    enemy.hp = enemy.maxHp = 100000;
    const enemyMedic = createConfiguredEnemy({ x: 700, y: 300 }, 'raider_medic');
    enemyMedic.speed = 0;
    const enemyAlly = createConfiguredEnemy({ x: 720, y: 300 }, 'raider');
    enemyAlly.hp -= 20;
    game.settlers = [playerMedic, ally];
    game.enemies = [enemy, enemyMedic, enemyAlly];
    stock.herbs = 0;
    startBattleFight();
    for (let frame = 0; frame < 180; frame++) {
      treatWounded(playerMedic, createSettlerTick(1 / 60));
      tickEnemy(enemyMedic, 1 / 60);
    }
    return {
      playerBag: playerMedic.bagHerbs,
      playerHealed: ally.hp > 60,
      enemyBag: enemyMedic.herbs,
      enemyHealed: enemyAlly.hp > enemyAlly.maxHp - 20,
      expectedEnemyBag: GAME_CONFIG.enemies.raider_medic.healer.bagSize
    };
  });
  expect(result.playerBag).toBe(0);
  expect(result.playerHealed).toBe(true);
  expect(result.enemyBag).toBe(result.expectedEnemyBag);
  expect(result.enemyHealed).toBe(true);
});

test('an enemy medic uses the player medic swing animation duration', async ({ page }) => {
  await openBattle(page);
  const swingLen = await page.evaluate(() => {
    const medic = createConfiguredEnemy({ x: 800, y: 300 }, 'raider_medic');
    const settler = createSettler('zombie', 1, 810, 300);
    game.settlers = [settler];
    game.enemies = [medic];
    medic.nextStrikeTick = 0;
    tickEnemy(medic, 1 / 60);
    return medic.swingLen;
  });
  expect(swingLen).toBe(0.3);
});

test('an enemy necromancer raises a nearby corpse despite an enemy unit being close', async ({ page }) => {
  await openBattle(page);
  const result = await page.evaluate(() => {
    const necromancer = createConfiguredEnemy({ x: 800, y: 300 }, 'undead_necromancer');
    const settler = createSettler('zombie', 1, 810, 300);
    game.settlers = [settler];
    game.enemies = [necromancer];
    game.corpses = [{ x: 905, y: 300, radius: 11, side: 'player', kind: 'zombie', age: 0, big: false, wormsTaken: false }];
    let animatedRaise = false;
    for (let frame = 0; frame < 120 && game.corpses.length; frame++) {
      tickEnemy(necromancer, 1 / 60);
      if (necromancer.raising && necromancer.working > 0) animatedRaise = true;
    }
    const raised = game.enemies.find(enemy => enemy.raisedBy === necromancer);
    return { corpseLeft: game.corpses.length, raised: !!raised, temporary: raised && raised.temporary > 0, animatedRaise };
  });
  expect(result).toEqual({ corpseLeft: 0, raised: true, temporary: true, animatedRaise: true });
});

test('a lone player necromancer advances to fight in Battles', async ({ page }) => {
  await openBattle(page);
  const movement = await page.evaluate(() => {
    const necromancer = Object.assign(createSettler('zombie', 1, 200, 300), { tool: 'necro_staff' });
    const enemy = createConfiguredEnemy({ x: 900, y: 300 }, 'raider');
    game.settlers = [necromancer];
    game.enemies = [enemy];
    startBattleFight();
    const before = necromancer.x;
    for (let frame = 0; frame < 60 && battle.phase === 'fight'; frame++) update(1 / 60);
    return { moved: necromancer.x > before, x: necromancer.x, before };
  });
  expect(movement.moved).toBe(true);
  expect(movement.x).toBeGreaterThan(movement.before);
});

test('a lone medic advances to fight in Battles', async ({ page }) => {
  await openBattle(page);
  const movement = await page.evaluate(() => {
    const medic = Object.assign(createSettler('zombie', 1, 200, 300), { role: 'worker', weapon: 'fist', tool: 'medbag' });
    const enemy = createConfiguredEnemy({ x: 900, y: 300 }, 'raider');
    game.settlers = [medic];
    game.enemies = [enemy];
    startBattleFight();
    const before = medic.x;
    for (let frame = 0; frame < 60 && battle.phase === 'fight'; frame++) update(1 / 60);
    return { moved: medic.x > before, x: medic.x, before };
  });
  expect(movement.moved).toBe(true);
  expect(movement.x).toBeGreaterThan(movement.before);
});

test('an enemy necromancer with only ghost escorts does not walk toward the hidden town hall in Battles', async ({ page }) => {
  await openBattle(page);
  const movement = await page.evaluate(() => {
    const necromancer = createConfiguredEnemy({ x: game.WORLD_WIDTH - 100, y: 300 }, 'undead_necromancer');
    const ghost = createConfiguredEnemy({ x: necromancer.x - 20, y: necromancer.y }, 'undead_ghost');
    game.settlers = [];
    game.enemies = [necromancer, ghost];
    const before = { x: necromancer.x, y: necromancer.y };
    tickEnemy(necromancer, 1 / 60);
    return { x: necromancer.x, y: necromancer.y, before, hall: { x: townHall.x, y: townHall.y } };
  });
  expect(movement.x).toBe(movement.before.x);
  expect(movement.y).toBe(movement.before.y);
  expect(movement.hall.x).toBeLessThan(0);
});

test('a battle ends when the last player ghost is temporarily gone, and enemies stop chasing the hidden hall', async ({ page }) => {
  await openBattle(page);
  const result = await page.evaluate(() => {
    const enemy = createConfiguredEnemy({ x: game.WORLD_WIDTH - 100, y: 300 }, 'raider');
    const ghost = createSettler('ghost', 1, 200, 300);
    ghost.ghostGone = 10;
    game.settlers = [ghost];
    game.enemies = [enemy];
    battle.phase = 'fight';
    const before = { x: enemy.x, y: enemy.y };
    tickEnemy(enemy, 1 / 60);
    updateBattle(0);
    return {
      moved: enemy.x !== before.x || enemy.y !== before.y,
      phase: battle.phase,
      winner: battle.winner
    };
  });
  expect(result).toEqual({ moved: false, phase: 'result', winner: 'red' });
});

test('a fighting settler keeps facing its target while it moves', async ({ page }) => {
  await openBattle(page);
  const maxAimError = await page.evaluate(() => {
    const at = (gx, gy) => ({ x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 });
    setBattleDifficulty('hard');
    battle.preset = 'humans:club'; battleTap(at(14, 13).x, at(14, 13).y);
    battle.preset = 'humans:club'; battleTap(at(26, 13).x, at(26, 13).y);
    startBattleFight();
    let seconds = 0, maxError = 0, samples = 0;
    while (battle.phase === 'fight' && seconds < 30) {
      update(1 / 60); seconds += 1 / 60;
      const settler = settlers[0];
      if (!settler) continue;
      const target = settler.fightTarget;
      if (!target || settler.swingT > 0) continue;
      const aimedAt = Math.atan2(target.y - settler.y, target.x - settler.x);
      const difference = Math.atan2(Math.sin(settler.facing - aimedAt), Math.cos(settler.facing - aimedAt));
      maxError = Math.max(maxError, Math.abs(difference));
      samples++;
    }
    return { maxError, samples };
  });
  expect(maxAimError.samples).toBeGreaterThan(0);
  expect(maxAimError.maxError).toBeLessThan(0.1);
});

test('battle melee fighters do not count approaching allies toward the melee limit', async ({ page }) => {
  await openBattle(page);
  const result = await page.evaluate(() => {
    const at = (gx, gy) => ({ x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 });
    for (const gy of [11, 12, 13, 14]) {
      battle.preset = 'humans:club'; battleTap(at(15, gy).x, at(15, gy).y);
    }
    battle.preset = 'humans:club'; battleTap(at(20, 13).x, at(20, 13).y);
    battle.preset = 'humans:bow'; battleTap(at(24, 13).x, at(24, 13).y);
    const melee = enemies.find(enemy => enemy.enemyKey === 'raider_club');
    const archer = enemies.find(enemy => enemy.enemyKey === 'raider_archer');
    enemies.forEach(enemy => { enemy.hp = enemy.maxHp = 100000; enemy.speed = 0; enemy.damage = 0; });
    startBattleFight();
    update(1 / 60);
    return {
      targets: settlers.map(settler => settler.fightTarget?.enemyKey),
      meleeCloser: settlers.every(settler =>
        Math.hypot(melee.x - settler.x, melee.y - settler.y) <
        Math.hypot(archer.x - settler.x, archer.y - settler.y))
    };
  });
  expect(result.meleeCloser).toBe(true);
  expect(result.targets).toEqual(['raider_club', 'raider_club', 'raider_club', 'raider_club']);
});

test('battle melee fighters do not chase a distant archer over a nearer attacker', async ({ page }) => {
  await openBattle(page);
  const result = await page.evaluate(() => {
    const at = (gx, gy) => ({ x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 });
    battle.preset = 'humans:club'; battleTap(at(15, 13).x, at(15, 13).y);
    battle.preset = 'humans:club'; battleTap(at(20, 13).x, at(20, 13).y);
    battle.preset = 'humans:bow'; battleTap(at(22, 13).x, at(22, 13).y);
    const settler = settlers[0];
    const melee = enemies.find(enemy => enemy.enemyKey === 'raider_club');
    const archer = enemies.find(enemy => enemy.enemyKey === 'raider_archer');
    enemies.forEach(enemy => { enemy.hp = enemy.maxHp = 100000; enemy.speed = 0; enemy.damage = 0; });
    startBattleFight();
    damageSettler(settler, 1, archer);
    update(1 / 60);
    return {
      target: settler.fightTarget?.enemyKey,
      meleeCloser: Math.hypot(melee.x - settler.x, melee.y - settler.y) <
        Math.hypot(archer.x - settler.x, archer.y - settler.y)
    };
  });
  expect(result.meleeCloser).toBe(true);
  expect(result.target).toBe('raider_club');
});

test('enemy fighters respect the 3/5 target limits', async ({ page }) => {
  await openBattle(page);
  const result = await page.evaluate(() => {
    const makeEnemy = (x, y) => {
      const enemy = createConfiguredEnemy({ x, y }, 'raider');
      enemy.speed = 0;
      return enemy;
    };
    const normal = createSettler('normal', 1, 600, 300);
    const reserve = createSettler('normal', 2, 900, 300);
    townHall.x = 1100; townHall.y = 750;
    game.settlers = [normal, reserve];
    game.enemies = [0, 1, 2, 3].map(i => makeEnemy(610, 300 + i * 2));
    tickEnemies(1 / 60);
    const normalCount = game.enemies.filter(enemy => enemy.attackTarget === normal).length;
    const normalOtherCount = game.enemies.filter(enemy => enemy.attackTarget === reserve).length;

    const big = Object.assign(createSettler('normal', 3, 600, 500), {
      type: 'big', bigBody: true, radius: 13, visualRadius: 18
    });
    const bigReserve = createSettler('normal', 4, 900, 500);
    game.settlers = [big, bigReserve];
    game.enemies = [0, 1, 2, 3, 4, 5].map(i => makeEnemy(610, 500 + i * 2));
    tickEnemies(1 / 60);
    return {
      normalCount,
      normalOtherCount,
      bigCount: game.enemies.filter(enemy => enemy.attackTarget === big).length,
      bigOtherCount: game.enemies.filter(enemy => enemy.attackTarget === bigReserve).length
    };
  });
  expect(result).toEqual({ normalCount: 3, normalOtherCount: 1, bigCount: 5, bigOtherCount: 1 });
});

test('battle deployment overlay stays during fight and layout changes recalculate an existing unit side', async ({ page }) => {
  await openBattle(page);
  const result = await page.evaluate(() => {
    battle.preset = 'humans:sword';
    battleTap(18 * TILE_SIZE + 15, 13 * TILE_SIZE + 15);
    battleTap(22 * TILE_SIZE + 15, 13 * TILE_SIZE + 15);
    const entry = battle.lineup.find(e => e.side === 'red');
    setBattleLayout('encirclement');
    setBattleFieldHighlight('always');
    battleTap(30 * TILE_SIZE + 15, 13 * TILE_SIZE + 15);
    startBattleFight();
    const zone = getEncirclementZone();
    const fillRect = ctx.fillRect;
    let overlayDrawn = false;
    ctx.fillRect = function (x, y, width, height) {
      if (x === zone.left && y === 0 && width === zone.right - zone.left && height === game.WORLD_HEIGHT) overlayDrawn = true;
      return fillRect.call(this, x, y, width, height);
    };
    try { render(); } finally { ctx.fillRect = fillRect; }
    return {
      phase: battle.phase,
      zoneSide: battleSide(entry.x, entry.y),
      unitSide: battleEntrySide(entry),
      overlayDrawn
    };
  });
  expect(result).toEqual({ phase: 'fight', zoneSide: 'green', unitSide: 'green', overlayDrawn: true });
});

test('panic speech interrupts old bubbles and uses faction phrases', async ({ page }) => {
  await openBattle(page);
  const result = await page.evaluate(() => {
    battle.preset = 'humans:sword';
    battleTap(18 * TILE_SIZE + 15, 13 * TILE_SIZE + 15);
    battleTap(22 * TILE_SIZE + 15, 13 * TILE_SIZE + 15);
    const modes = [];
    for (const mode of ['battle', 'endless']) {
      if (mode === 'endless') {
        game.gameMode = 'endless';
        window.sim.start('panic-voices-endless');
        game.enemies = [createConfiguredEnemy({ x: townHall.x + 180, y: townHall.y }, 'raider')];
      }
      const settler = settlers[0], enemy = enemies[0];
      settler.panic = true;
      settler.say = { text: 'Old player phrase', until: game.pathTick + 500 };
      settler.panicVoiceSpoken = false;
      panic(settler, { dt: 1 / 60, tents: [] });

      enemy.panic = true;
      enemy.say = { text: 'Old enemy phrase', until: game.pathTick + 500 };
      enemy.panicVoiceSpoken = false;
      enemyPanic(enemy, 1 / 60);

      const playerFaction = getPlayerFaction().id;
      const playerPhrases = t(`voice.${playerFaction}.panic`).split('|');
      const enemyFaction = enemyFactionOf(enemy.enemyKey).id;
      const enemyPhrases = t(`voice.${enemyFaction}.panic`).split('|');
      modes.push({
        mode,
        playerInterrupted: settler.say?.text !== 'Old player phrase',
        playerInPhrases: playerPhrases.includes(settler.say?.text),
        enemyInterrupted: enemy.say?.text !== 'Old enemy phrase',
        enemyInPhrases: enemyPhrases.includes(enemy.say?.text),
        playerVoiceOnce: settler.panicVoiceSpoken,
        enemyVoiceOnce: enemy.panicVoiceSpoken
      });
    }
    return modes;
  });
  for (const resultMode of result) {
    expect(resultMode.playerInterrupted).toBe(true);
    expect(resultMode.playerInPhrases).toBe(true);
    expect(resultMode.enemyInterrupted).toBe(true);
    expect(resultMode.enemyInPhrases).toBe(true);
    expect(resultMode.playerVoiceOnce).toBe(true);
    expect(resultMode.enemyVoiceOnce).toBe(true);
  }
});

test('a panicking settler faces its escape direction, not a nearby enemy', async ({ page }) => {
  await openBattle(page);
  const facing = await page.evaluate(() => {
    battle.preset = 'humans:sword';
    battleTap(18 * TILE_SIZE + 15, 13 * TILE_SIZE + 15);
    battleTap(22 * TILE_SIZE + 15, 13 * TILE_SIZE + 15);
    const settler = settlers[0], enemy = enemies[0];
    settler.panic = true;
    settler.fightTarget = enemy;
    panic(settler, { dt: 1 / 60, tents: [] });
    settler.lastX = settler.x + 5;
    settler.lastY = settler.y;
    tickAnimation(settler, 1 / 60);
    return {
      facing: settler.facing,
      fightTargetCleared: settler.fightTarget === null
    };
  });
  expect(facing.facing).toBeCloseTo(Math.PI, 1);
  expect(facing.fightTargetCleared).toBe(true);
});

test('a fighting settler faces its movement direction instead of an enemy behind a wall', async ({ page }) => {
  await openBattle(page);
  const facing = await page.evaluate(() => {
    setBattleDifficulty('hard');
    battle.preset = 'humans:club'; battleTap(18 * TILE_SIZE + 15, 13 * TILE_SIZE + 15);
    battle.preset = 'humans:club'; battleTap(22 * TILE_SIZE + 15, 13 * TILE_SIZE + 15);
    const settler = settlers[0], enemy = enemies[0];
    buildings.push(createBuildingBlueprint('wall_stone', 20 * TILE_SIZE + 15, 13 * TILE_SIZE + 15));
    invalidateAllPaths();
    settler.fightTarget = enemy;
    settler.lastX = settler.x;
    settler.lastY = settler.y + 5;
    tickAnimation(settler, 1 / 60);
    return {
      facing: settler.facing,
      visible: hasClearEnemyLine(settler.x, settler.y, enemy.x, enemy.y, settler.radius)
    };
  });
  expect(facing.visible).toBe(false);
  expect(facing.facing).toBeCloseTo(-Math.PI / 2, 1);
});

test('a spear routes around its own wall while approaching an enemy in battle', async ({ page }) => {
  await openBattle(page);
  const result = await page.evaluate(() => {
    battle.preset = 'humans:spear';
    battleTap(18 * TILE_SIZE + 15, 13 * TILE_SIZE + 15);
    battle.preset = 'humans:sword';
    battleTap(22 * TILE_SIZE + 15, 13 * TILE_SIZE + 15);
    const spear = settlers[0], enemy = enemies[0];
    const wall = createBuildingBlueprint('wall_stone', 20 * TILE_SIZE + 15, 13 * TILE_SIZE + 15);
    buildings.push(wall);
    invalidateAllPaths();
    const startX = spear.x, startY = spear.y;
    const tick = {
      meleeFighting: new Map(), meleeOn: new Map(), meleeAngles: new Map(),
      isWaveActive: false, tentAssault: false, defendersCount: 0
    };
    let maxMove = 0;
    for (let i = 0; i < 180; i++) {
      engageEnemy(spear, tick, enemy, enemy, 1 / 60);
      maxMove = Math.max(maxMove, Math.hypot(spear.x - startX, spear.y - startY));
    }
    return {
      maxMove: Math.round(maxMove),
      moved: Math.hypot(spear.x - startX, spear.y - startY) > 1,
      ownWallUntouched: wall.hp === wall.maxHp
    };
  });
  expect(result.maxMove).toBeGreaterThan(1);
  expect(result.moved).toBe(true);
  expect(result.ownWallUntouched).toBe(true);
});

test('melee units do not recoil while closing on a large enemy', async ({ page }) => {
  await openBattle(page);
  const movement = await page.evaluate(() => {
    const at = (gx, gy) => ({ x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 });
    for (const gy of [7, 9, 11, 15, 17]) {
      battle.preset = 'humans:sword'; battleTap(at(14, gy).x, at(14, gy).y);
    }
    battle.preset = 'humans:big_sword'; battleTap(at(26, 13).x, at(26, 13).y);
    const target = enemies[0];
    target.hp = target.maxHp = 1_000_000;
    target.trapped = true;
    startBattleFight();
    const previous = settlers.map(s => ({ x: s.x, y: s.y }));
    const reachedMelee = new Set();
    let reversals = 0, maxStepRatio = 0;
    for (let frame = 0; frame < 60 * 18 && battle.phase === 'fight'; frame++) {
      update(1 / 60);
      settlers.forEach((unit, i) => {
        const vx = unit.x - previous[i].x, vy = unit.y - previous[i].y;
        const progress = vx * (target.x - unit.x) + vy * (target.y - unit.y);
        if (!reachedMelee.has(unit) && progress < -0.5) reversals++;
        const weaponRange = getWeaponStats(unit, 'combat').range;
        const meleeReach = unit.visualRadius + target.radius + Math.max(6, weaponRange - TILE_SIZE);
        if (Math.hypot(unit.x - target.x, unit.y - target.y) <= meleeReach) reachedMelee.add(unit);
        maxStepRatio = Math.max(maxStepRatio, Math.hypot(vx, vy) / (unit.speed * GAME_CONFIG.movementScale));
        previous[i] = { x: unit.x, y: unit.y };
      });
    }
    return { reversals, maxStepRatio, reached: reachedMelee.size, assigned: settlers.filter(unit => unit.fightTarget === target).length };
  });
  expect(movement.assigned).toBe(5);
  expect(movement.reached).toBe(5);
  expect(movement.reversals).toBe(0);
  expect(movement.maxStepRatio).toBeLessThanOrEqual(1.01);
});

test('melee fighters do not recoil when paths are replanned toward moving enemies', async ({ page }) => {
  await openBattle(page);
  const movement = await page.evaluate(() => {
    const at = (gx, gy) => ({ x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 });
    for (const gy of [11, 12, 13, 14, 15]) {
      battle.preset = 'humans:sword'; battleTap(at(14, gy).x, at(14, gy).y);
      battle.preset = 'humans:sword'; battleTap(at(20, gy).x, at(20, gy).y);
    }
    for (const unit of [...settlers, ...enemies]) unit.hp = unit.maxHp = 1_000_000;
    startBattleFight();
    const previous = settlers.map(s => ({ x: s.x, y: s.y, dx: 0, dy: 0 }));
    let reversals = 0, sharpTurns = 0;
    for (let frame = 0; frame < 60 * 15 && battle.phase === 'fight'; frame++) {
      update(1 / 60);
      settlers.forEach((unit, i) => {
        const old = previous[i], dx = unit.x - old.x, dy = unit.y - old.y;
        const step = Math.hypot(dx, dy);
        const target = unit.fightTarget;
        if (target && dx * (target.x - unit.x) + dy * (target.y - unit.y) < -0.5) reversals++;
        if (step > 0.1 && Math.hypot(old.dx, old.dy) > 0.1 && dx * old.dx + dy * old.dy < -step * Math.hypot(old.dx, old.dy) * 0.5) {
          sharpTurns++;
        }
        previous[i] = { x: unit.x, y: unit.y, dx, dy };
      });
    }
    return { reversals, sharpTurns, assigned: settlers.filter(unit => unit.fightTarget && enemies.includes(unit.fightTarget)).length };
  });
  expect(movement.assigned).toBe(5);
  expect(movement.reversals).toBe(0);
  expect(movement.sharpTurns).toBe(0);
});

test('the pause menu leaves battle mode and the Endless map size comes back (#38, #145)', async ({ page }) => {
  await openGame(page);
  await page.evaluate(() => { mapSettings = { cols: 60, rows: 60 }; showMenuScreen('home'); });
  await page.evaluate(() => showMenuScreen('modes')); await page.click('#mode-battles');
  await page.click('#battle-play');
  await page.click('#btn-pause-toggle'); // the Menu is the pause button at the top now (#145)
  await page.click('#exit-to-menu-button');
  // out of the battle: Endless, or already the world behind the menu (#193)
  const r = await page.evaluate(() => ({ outOfBattle: ['endless', 'menu'].includes(gameMode), map: mapSettings, menu: getComputedStyle(document.getElementById('main-menu')).display !== 'none' }));
  expect(r).toEqual({ outOfBattle: true, map: { cols: 60, rows: 60 }, menu: true });
  await expect(page.locator('#bottom-panel')).toBeAttached();
});

test('in a battle the unarmed fight instead of running off to shelter (#38)', async ({ page }) => {
  await openBattle(page);
  const r = await page.evaluate(() => {
    const at = (gx, gy) => ({ x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 });
    battle.preset = 'humans:fist'; battleTap(at(18, 10).x, at(18, 10).y);
    battle.preset = 'humans:sword'; battleTap(at(18, 12).x, at(18, 12).y);
    battle.preset = 'humans:club'; battleTap(at(22, 11).x, at(22, 11).y);
    const fist = settlers.find(s => s.weapon === 'fist');
    startBattleFight();
    for (let f = 0; f < 120; f++) update(1 / 60);
    return { insideField: fist.x > 60 && fist.y > 60, nearFight: Math.hypot(fist.x - at(22, 11).x, fist.y - at(22, 11).y) < 150 };
  });
  expect(r).toEqual({ insideField: true, nearFight: true });
});

test('after a battle, Endless starts with a normal town hall (#135)', async ({ page }) => {
  await openGame(page);
  await page.evaluate(() => {
    startBattleMode();
    leaveBattleMode();
    showMenuScreen('endless');
    document.getElementById('play-button').click();
  });
  await started(page);
  const r = await page.evaluate(() => {
    return { hp: townHall.hp, maxHp: townHall.maxHp, inWorld: townHall.x > 0 && townHall.x < WORLD_WIDTH };
  });
  expect(r).toEqual({ hp: 100, maxHp: 100, inWorld: true });
});

test('the line splitting the field shows while placing, not in the fight or the result', async ({ page }) => {
  await openBattle(page);
  const r = await page.evaluate(() => {
    // the midline is the one dashed line the game draws
    let drawn = 0;
    const original = ctx.setLineDash;
    ctx.setLineDash = function (dash) { if (dash.length) drawn++; return original.call(this, dash); };
    const at = phase => { battle.phase = phase; drawn = 0; render(); return drawn; };
    let result;
    try { result = { setup: at('setup'), fight: at('fight'), result: at('result') }; } finally { ctx.setLineDash = original; }
    battle.phase = 'setup';
    return result;
  });
  expect(r).toEqual({ setup: 1, fight: 0, result: 0 });
});

test('every placed unit keeps its look, and a new one leaves the others theirs (#306)', async ({ page }) => {
  await openBattle(page);
  const r = await page.evaluate(() => {
    const at = (gx, gy) => ({ x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 });
    const look = u => `${u.look.female ? 'F' : 'M'}${u.look.style}/${u.look.shade}`;
    const faces = () => ({ green: settlers.map(look), red: enemies.map(look) });
    battle.preset = 'humans:sword'; battleTap(at(10, 10).x, at(10, 10).y);
    battle.preset = 'humans:bow'; battleTap(at(10, 12).x, at(10, 12).y);
    battle.preset = 'humans:big_spear'; battleTap(at(30, 10).x, at(30, 10).y);
    const before = faces();
    battle.preset = 'humans:spear'; battleTap(at(12, 10).x, at(12, 10).y); // the line-up made again: the three keep their looks
    const placed = faces();
    resetBattleUnits(); // as after a fight: made again
    const rebuilt = faces();
    return { before, placed, rebuilt, everyEntryHasOne: battle.lineup.every(e => e.look) };
  });
  expect(r.placed.green).toHaveLength(3);
  expect(r.placed.green.slice(0, 2)).toEqual(r.before.green);
  expect(r.placed.red).toEqual(r.before.red);
  expect(r.rebuilt).toEqual(r.placed);
  expect(r.everyEntryHasOne).toBe(true);
});

test('a placed dummy keeps its look when another building is placed', async ({ page }) => {
  await openBattle(page);
  const r = await page.evaluate(() => {
    const at = (gx, gy) => ({ x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 });
    battle.category = 'buildings';
    battle.building = 'dummy';
    battleTap(at(10, 10).x, at(10, 10).y);
    const first = buildings.find(b => b.type === 'dummy').variant;
    battle.building = 'wall_wood';
    battleTap(at(12, 10).x, at(12, 10).y);
    const afterPlacement = buildings.find(b => b.type === 'dummy').variant;
    resetBattleUnits();
    const afterReset = buildings.find(b => b.type === 'dummy').variant;
    return { first, entry: battle.lineup.find(e => e.building === 'dummy').variant, afterPlacement, afterReset };
  });
  expect(typeof r.first).toBe('string');
  expect(r.entry).toBe(r.first);
  expect(r.afterPlacement).toBe(r.first);
  expect(r.afterReset).toBe(r.first);
});

test('placed units face the other side, red ones too (playtest: the enemies stood facing away)', async ({ page }) => {
  await openBattle(page);
  const r = await page.evaluate(() => {
    const at = (gx, gy) => ({ x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 });
    const left = at(10, 10), right = at(30, 10);
    battle.preset = 'humans:sword'; battleTap(left.x, left.y);
    battle.preset = 'humans:big_spear'; battleTap(right.x, right.y);
    return { green: Math.cos(settlers[0].facing || 0), red: Math.cos(enemies[0].facing || 0) };
  });
  expect(r.green).toBeGreaterThan(0.9);
  expect(r.red).toBeLessThan(-0.9);
});
