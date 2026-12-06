import { test, expect } from './helpers.mjs';
import { openGame } from './helpers.mjs';

// The HUD: the top bar, the strip of the main stock, the dock and the sheets it opens; every way into a
// sheet and out of it
const body = page => page.evaluate(() => ({
  sheet: document.body.classList.contains('sheet-open'),
  placing: document.body.classList.contains('placing'),
  stock: document.body.classList.contains('resources-open')
}));
const esc = page => page.keyboard.press('Escape');

test('the bars slide in for a game and away for the menu', async ({ page }) => {
  await openGame(page);
  await expect(page.locator('#top-bar')).toBeHidden(); // the menu: no bars
  await expect(page.locator('#dock')).toBeHidden();
  await page.click('#play-button');
  await expect(page.locator('#top-bar')).toBeVisible();
  await expect(page.locator('#dock')).toBeVisible();
  await expect(page.locator('#resource-strip')).toBeVisible();
  await expect(page.locator('#sheet-frame')).toBeHidden(); // a game starts with the sheet closed
  await page.evaluate(() => exitToMainMenu());
  await expect(page.locator('#top-bar')).toBeHidden();
  await expect(page.locator('#dock')).toBeHidden();
});

test('a dock button opens its sheet and closes it again; another tab swaps it; Point, Esc and a map tap close it', async ({ page }) => {
  await openGame(page);
  await page.click('#play-button');
  const build = page.locator('[data-arg="tab-build"]');
  await build.click();
  await expect(page.locator('#build-actions')).toBeVisible();
  await expect(build).toHaveClass(/active/);
  await build.click();
  await expect(page.locator('#sheet-frame')).toBeHidden();
  await expect(build).not.toHaveClass(/active/);

  await build.click();
  await page.click('[data-arg="tab-craft"]');
  await expect(page.locator('#craft-tools')).toBeVisible(); // Craft, its Tools first (#261)
  await expect(page.locator('#build-actions')).toBeHidden();
  await expect(page.locator('#btn-interact')).toHaveCount(0);
  await page.evaluate(() => PAGE_ACTIONS.pointMode());
  expect(await body(page)).toEqual({ sheet: false, placing: false, stock: false });

  await build.click();
  await esc(page);
  expect((await body(page)).sheet).toBe(false);

  await build.click();
  const box = await page.locator('#gameCanvas').boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + 80);
  expect((await body(page)).sheet).toBe(false);
});

test('the dock sheet stays the same size when the units roster grows', async ({ page }) => {
  await openGame(page);
  await page.click('#play-button');
  await page.click('[data-arg="tab-units"]');
  await page.evaluate(() => {
    const unit = game.settlers[0];
    game.settlers = Array.from({ length: 60 }, (_, i) => ({ ...unit, id: 1000 + i, name: `Settler ${i}` }));
    updateUnitsTab(true);
  });
  const unitsSize = await page.locator('#sheet-frame').evaluate(element => ({
    height: element.getBoundingClientRect().height,
    content: element.scrollHeight,
    viewport: innerHeight
  }));
  await page.click('[data-arg="tab-build"]');
  const buildHeight = await page.locator('#sheet-frame').evaluate(element => element.getBoundingClientRect().height);
  expect(unitsSize.content).toBeGreaterThan(unitsSize.height);
  expect(unitsSize.height).toBeCloseTo(unitsSize.viewport * 0.3, 0);
  expect(buildHeight).toBeCloseTo(unitsSize.height, 0);
});

test('a dock sheet can open to 40% of the screen in landscape', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await openGame(page);
  await page.click('#play-button');
  await page.click('[data-arg="tab-build"]');
  const size = await page.locator('#sheet-frame').evaluate(element => ({
    height: element.getBoundingClientRect().height,
    viewport: innerHeight
  }));
  expect(size.height).toBeCloseTo(size.viewport * 0.4, 0);
});

test('the Units dock icon follows the faction and its Give menu closes with the sheet or tab', async ({ page }) => {
  await openGame(page);
  await page.click('#play-button');
  const icon = await page.evaluate(() => {
    setSideFaction('player', 'demons');
    updateUI();
    return {
      dock: document.getElementById('tab-units-icon').dataset.icon,
      population: document.getElementById('population-icon').dataset.icon,
      expected: GAME_CONFIG.settlerTypes[getPlayerFaction().startUnits].icon,
      faction: getPlayerFaction().id
    };
  });
  expect(icon).toEqual({ dock: icon.expected, population: icon.expected, expected: icon.expected, faction: 'demons' });

  await page.evaluate(() => {
    game.armory = { 'gear:helmet': 1 };
    updateUnitsTab(true);
  });
  await page.click('#tab-btn-units');
  await page.locator('#tab-units .unit-tile .tile-act').first().click();
  await expect(page.locator('#tab-units .unit-give')).toBeVisible();
  await page.click('[data-arg="tab-build"]');
  await expect(page.locator('#tab-units .unit-give')).toHaveCount(0);

  await page.click('#tab-btn-units');
  await page.locator('#tab-units .unit-tile .tile-act').first().click();
  await expect(page.locator('#tab-units .unit-give')).toBeVisible();
  await page.click('#tab-btn-units');
  await expect(page.locator('#tab-units .unit-give')).toHaveCount(0);
});

test('picking a building puts the sheet away and shows its chip: a tap brings the sheet back, × or Esc puts it down', async ({ page }) => {
  await openGame(page);
  await page.click('#play-button');
  await page.click('[data-arg="tab-build"]');
  await page.click('#btn-wall_wood');
  await expect(page.locator('#sheet-frame')).toBeHidden();
  await expect(page.locator('#placing-chip')).toBeVisible();
  await expect(page.locator('#placing-what')).toContainText('Деревянная стена');

  await page.click('#placing-what'); // back to the sheet, the wall still in hand
  await expect(page.locator('#build-actions')).toBeVisible();
  await expect(page.locator('#placing-chip')).toBeHidden();
  expect(await page.evaluate(() => buildMode)).toBe('wall_wood');
  await esc(page); // the wall goes first
  expect(await page.evaluate(() => buildMode)).toBe('interact');
  await esc(page); // then the sheet
  expect(await body(page)).toEqual({ sheet: false, placing: false, stock: false });

  await page.click('[data-arg="tab-build"]');
  await expect(page.locator('#build-action-controls .panel-heading')).toHaveText('Действия');
  await expect(page.locator('#build-action-controls #btn-demolish, #build-action-controls #btn-repair-all')).toHaveCount(2);
  await page.click('#btn-demolish');
  await expect(page.locator('#placing-chip')).toBeVisible();
  await page.click('#placing-close');
  await expect(page.locator('#placing-chip')).toBeHidden();
  expect(await page.evaluate(() => buildMode)).toBe('interact');
});

test('Esc with nothing open or picked leaves possession, as before', async ({ page }) => {
  await openGame(page);
  await page.click('#play-button');
  await page.evaluate(() => { selectedSettler = settlers[0]; switchPossession(); }); // (#326: the selected one)
  expect(await page.evaluate(() => !!getPossessed())).toBe(true);
  await page.click('[data-arg="tab-build"]');
  await esc(page); // the sheet first
  expect(await page.evaluate(() => !!getPossessed())).toBe(true);
  await esc(page);
  expect(await page.evaluate(() => !!getPossessed())).toBe(false);
});

test('the strip shows the main stock and drops down all of it; a sheet and the strip never show together', async ({ page }) => {
  await openGame(page);
  await page.click('#play-button');
  await page.evaluate(() => { isPaused = true; stock.wood = 77; updateUI(); }); // (paused: nobody brings wood in between)
  await expect(page.locator('#strip-wood')).toHaveText('77');
  await expect(page.locator('#strip-pop')).toHaveText(/\d+\/\d+/);
  await page.click('#resource-strip');
  await expect(page.locator('#resources-hud')).toBeVisible();
  await page.click('[data-arg="tab-build"]'); // a sheet closes the stock
  expect(await body(page)).toEqual({ sheet: true, placing: false, stock: false });
  await page.click('#resource-strip'); // and the stock the sheet
  expect(await body(page)).toEqual({ sheet: false, placing: false, stock: true });
  await esc(page);
  await expect(page.locator('#resources-hud')).toBeHidden();
});

test('the wave in the middle of the top bar: m:ss, a bar running down, the last seconds marked', async ({ page }) => {
  await openGame(page);
  await page.click('#play-button');
  const r = await page.evaluate(() => {
    waveTimer = 75.2; waveInterval = 90; updateUI();
    const time = document.getElementById('wave-timer').innerText;
    const bar = parseFloat(document.getElementById('wave-progress').style.width);
    waveTimer = 8; updateUI();
    return { time, bar: Math.round(bar), soon: document.getElementById('top-wave').classList.contains('soon') };
  });
  expect(r).toEqual({ time: '1:16', bar: 84, soon: true });
});

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true });
  test('a building mode stays after placing, until its chip puts it down', async ({ page }) => {
    await openGame(page);
    await page.click('#play-button');
    const placed = await page.evaluate(() => {
      window.sim.helpers.clearResources(); // (all of it: a cactus, ore or a boar on a tap tile raced on CI)
      resetTileIndex();
      stock.wood = 100;
      setMode('wall_wood');
      const rect = canvas.getBoundingClientRect();
      const screen = (x, y) => [rect.left + ((x - camera.x) * getViewScale() + canvas.width / 2) * rect.width / canvas.width,
        rect.top + ((y - camera.y) * getViewScale() + canvas.height / 2) * rect.height / canvas.height];
      processInteraction(...screen(townHall.x - 3 * TILE_SIZE, townHall.y - 3 * TILE_SIZE));
      processInteraction(...screen(townHall.x + 3 * TILE_SIZE, townHall.y - 3 * TILE_SIZE));
      return { blueprints: blueprints.length, mode: buildMode };
    });
    expect(placed).toEqual({ blueprints: 2, mode: 'wall_wood' });
    await page.click('#placing-close');
    expect(await page.evaluate(() => buildMode)).toBe('interact');
  });
});

test('battle: a category opens its sheet, picking a unit shows it on the chip; the top bar counts both sides', async ({ page }) => {
  await openGame(page);
  await page.evaluate(() => showMenuScreen('home'));
  await page.evaluate(() => showMenuScreen('modes')); await page.click('#mode-battles');
  await page.click('#battle-play'); // (#417: Battles opens its settings first)
  await expect(page.locator('#placing-chip')).toBeVisible(); // what a tap places, from the start
  await page.click('[data-battle-category="units"]');
  await expect(page.locator('#battle-presets')).toBeVisible();
  await page.click('[data-battle-gear="big"]'); // (#326: a big one by the switch)
  await page.click('#battle-presets [data-preset="humans:spear"]');
  await expect(page.locator('#sheet-frame')).toBeVisible();
  await expect(page.locator('#placing-what')).toContainText('Богатырь, копьё');
  await expect(page.locator('#placing-close')).toBeHidden(); // a battle always has something picked
  await page.click('[data-battle-category="buildings"]');
  await expect(page.locator('#battle-presets [data-preset="wall_wood"]')).toBeVisible();
  await page.click('#battle-presets [data-preset="wall_wood"]');
  await expect(page.locator('#sheet-frame')).toBeVisible();
  await page.evaluate(() => {
    const at = (gx, gy) => ({ x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 });
    battleTap(at(30, 10).x, at(30, 10).y);
    setBattleCategory('units');
    battle.preset = 'humans:sword';
    battleTap(at(10, 10).x, at(10, 10).y);
    battleTap(at(10, 12).x, at(10, 12).y);
    battleTap(at(COLS - 8, 10).x, at(COLS - 8, 10).y);
    updateBattle(0);
  });
  await expect(page.locator('#battle-count-green')).toHaveText('2');
  await expect(page.locator('#battle-count-red')).toHaveText('1');
  // clearing each side: its broom either side of the top bar's phase (#255, #326)
  await expect(page.locator('#battle-clear-red')).toBeVisible();
  await expect(page.locator('#battle-clear-green')).toBeVisible();
  await page.click('#battle-fight');
  await expect(page.locator('#battle-clear-red')).toBeHidden();
  await expect(page.locator('#battle-auto')).toHaveCount(0);
  await expect(page.locator('#placing-chip')).toBeHidden();
  await expect(page.locator('#sheet-frame')).toBeHidden();
  await expect(page.locator('#battle-cancel')).toBeVisible();
  await expect(page.locator('#battle-phase-label')).toHaveText('Бой');
});

test('editor: a category opens its sheet, a tool or the eraser shows on the chip; the top bar has the map\'s name', async ({ page }) => {
  await openGame(page);
  await page.evaluate(() => showMenuScreen('home'));
  await page.click('#mode-editor');
  await page.evaluate(() => newEditorMap(false));
  await expect(page.locator('#editor-map-label')).toHaveText('Карта');
  await page.click('[data-editor-category="nature"]');
  await page.click('#editor-tools [data-tool="tree"]');
  await page.click('[data-editor-category="nature"]');
  await expect(page.locator('#sheet-frame')).toBeHidden();
  await expect(page.locator('#placing-what')).toContainText('Дерево');
  await page.click('#editor-erase');
  await expect(page.locator('#placing-what')).toContainText('Ластик');
  await page.click('.top-editor'); // the map's sheet
  await page.fill('#editor-name', 'Остров');
  await expect(page.locator('#editor-map-label')).toHaveText('Остров');
});

test('the open sheet shows the stock of what its prices ask for, by the prices (the friend\'s playtest)', async ({ page }) => {
  await openGame(page);
  await page.click('#play-button');
  // paused: nobody brings wood in between (it raced on CI: 44; with no settlers at all the colony was lost)
  await page.evaluate(() => { isPaused = true; stock.wood = 42; stock.leather = 3; updateUI(); });
  await page.click('[data-arg="tab-build"]');
  await expect(page.locator('#sheet-stock [data-res="wood"] b')).toHaveText('42');
  await expect(page.locator('#sheet-stock [data-res="leather"] b')).toHaveText('3'); // the tent
  await page.evaluate(() => { stock.wood = 7; updateUI(); });
  await expect(page.locator('#sheet-stock [data-res="wood"] b')).toHaveText('7');
  await page.click('[data-arg="tab-craft"]'); // Craft's Tools: they take wood and stone
  await expect(page.locator('#sheet-stock [data-res="stone"]')).toBeVisible();
  await expect(page.locator('#sheet-stock [data-res="iron"]')).toBeVisible(); // (the iron axe)
  await expect(page.locator('#sheet-stock [data-res="leather"]')).toBeVisible(); // (gear too, all in one, #279)
});

test('Point action takes the selection off the settler without a dock button (#232)', async ({ page }) => {
  await openGame(page);
  await page.click('#play-button');
  await page.evaluate(() => { selectedSettler = settlers[0]; updateUI(); });
  await expect(page.locator('#btn-deselect')).toBeVisible();
  await expect(page.locator('#btn-interact')).toHaveCount(0);
  await page.evaluate(() => PAGE_ACTIONS.pointMode());
  expect(await page.evaluate(() => selectedSettler)).toBeNull();
});

test('a tap on the town hall opens its card with hiring; a damaged building\'s card orders its repair (#211)', async ({ page }) => {
  await openGame(page);
  await page.click('#play-button');
  await page.evaluate(() => { stock.food = 100; isPaused = true; mouse.x = townHall.x; mouse.y = townHall.y; buildMode = 'interact'; handleCanvasClick(); updateUI(); });
  await expect(page.locator('#building-card')).toBeVisible();
  await expect(page.locator('#card-title')).toContainText('Ратуша');
  const settlers0 = await page.evaluate(() => settlers.length);
  // (the bottom panel slides up from below the screen as a game begins: tapped once it's there and still, or the
  // press and the release fall on different things and it's no click)
  await expect(page.locator('#hall-hire #btn-hire-normal')).toBeInViewport();
  await page.waitForFunction(() => !document.getAnimations().some(a => a instanceof CSSTransition && a.playState === 'running'));
  await page.click('#hall-hire #btn-hire-normal');
  // (if nobody was hired, the failure says what the game answered)
  const hired = await page.evaluate(() => ({ count: settlers.length, said: document.getElementById('toast-notification').textContent }));
  expect(hired.count, `the game said: "${hired.said}"`).toBe(settlers0 + 1);
  // a damaged wall: its card, its repair
  await page.evaluate(() => {
    // (nobody stands where the wall goes: a tap there would pick the settler, not the wall)
    for (const s of settlers) { s.x = townHall.x - 150; s.y = townHall.y; }
    const wall = window.sim.helpers.placeBuilding('wall_wood', townHall.x + 120 + 15 - ((townHall.x + 120) % 30), townHall.y + 15 - (townHall.y % 30));
    wall.hp = wall.maxHp / 2;
    mouse.x = wall.x; mouse.y = wall.y; handleCanvasClick(); updateUI();
  });
  await expect(page.locator('#card-title')).toContainText('Деревянная стена');
  await page.locator('#card-actions button', { hasText: 'Починить' }).click();
  expect(await page.evaluate(() => buildings.find(b => b.type === 'wall_wood' && !b.enemyCampStructure).repairRequested)).toBe(true);
});
