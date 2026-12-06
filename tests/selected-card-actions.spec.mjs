import { test, expect, openGame } from './helpers.mjs';

test('the selected card closes name editing when another part of the card is pressed', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  await page.evaluate(() => {
    selectedSettler = settlers[0];
    updateUI();
  });
  const normalWidth = await page.locator('#selected-bar').evaluate(card => card.offsetWidth);

  await page.click('#selected-settler-txt');
  await expect(page.locator('#selected-bar')).toHaveClass(/editing-name/);
  await expect(page.locator('#selected-bar')).toHaveJSProperty('offsetWidth', normalWidth);
  await page.locator('#selected-name').fill('New name');
  await page.locator('#selected-info').click();

  await expect(page.locator('#selected-bar')).not.toHaveClass(/editing-name/);
  await expect(page.locator('#selected-settler-txt')).toHaveText('New name');
  await expect(page.locator('#sel-hint')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('the dismissal button is red and movement orders replace Hold with Free', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  await page.evaluate(() => {
    const settler = settlers[0];
    selectedSettler = settler;
    updateUI();
  });

  await expect(page.locator('#btn-dismiss')).toBeVisible();
  await expect(page.locator('#btn-dismiss')).toHaveCSS('background-image', /frame-red\.webp/);
  await expect(page.locator('#btn-hold')).toBeVisible();
  await expect(page.locator('#btn-free')).toBeHidden();

  await page.evaluate(() => {
    settlers[0].orderSpot = { x: settlers[0].x + 1, y: settlers[0].y };
    updateUI();
  });
  await expect(page.locator('#btn-hold')).toBeHidden();
  await expect(page.locator('#btn-free')).toBeVisible();
  expect(errors).toEqual([]);
});

test('a selected settler gets a personal gather order while unselected resources remain global', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  const result = await page.evaluate(() => {
    isPaused = true;
    window.sim.helpers.clearResources();
    const worker = settlers[0];
    Object.assign(worker, {
      y: townHall.y,
      role: 'worker',
      tool: 'none',
      weapon: 'fist',
      carrying: null,
      isPossessed: false
    });
    const grid = getGridPos(townHall.x + 150, townHall.y);
    const resource = { x: grid.gx * TILE_SIZE + 15, y: grid.gy * TILE_SIZE + 15, hp: 1, maxHp: 1, priority: 0 };
    worker.x = resource.x + 200;
    settlers = [worker];
    selectedSettler = null;
    selectedGroup = [];
    sticks.push(resource);
    resetTileIndex();
    mouse.x = resource.x;
    mouse.y = resource.y;
    handleCanvasClick();
    const globalPriority = resource.priority;

    resource.priority = 0;
    worker.x = resource.x - 26;
    selectedSettler = worker;
    resetTileIndex();
    buildMode = 'interact';
    handleCanvasClick();
    const personal = { order: worker.order?.kind, target: worker.order?.target === resource, priority: resource.priority };
    for (let i = 0; i < 120 && sticks.includes(resource); i++) tickSettlers(1 / 60);
    const collected = !sticks.includes(resource);
    const carried = worker.carrying?.type;
    return { globalPriority, personal, collected, carried };
  });
  expect(result).toEqual({ personal: { order: 'harvest', target: true, priority: 0 }, collected: true, carried: 'wood', globalPriority: 1 });
  expect(errors).toEqual([]);
});
