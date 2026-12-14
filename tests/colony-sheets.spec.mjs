import { test, expect, openGame } from './helpers.mjs';

// The colony's sheets (the pre-release audit, 2026-11-30): a settler picked in the Units list is followed by
// the camera; plain words on the small buttons; the zones' Remove and the base's border apart from the
// zones; hiring and upgrading in the town hall; Craft's places headed by their buildings

test('a settler picked in the Units list is followed by the camera until the map is dragged', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  await page.evaluate(() => { isPaused = true; });
  await page.click('#tab-btn-units');
  const tile = page.locator('#tab-units .unit-tile').first();
  await expect(tile.locator('.unit-give-btn')).toHaveText('Выдать');
  await expect(tile.locator('.unit-remove-btn')).toHaveText('Снять');
  await expect(page.locator('#tab-units .unit-card-btn')).toHaveCount(0);
  await page.evaluate(() => { game.armory = {}; updateUnitsTab(true); });
  await tile.locator('.unit-give-btn').click();
  await expect(tile.locator('.unit-give .give-empty')).toHaveText('Нечего выдать');
  await tile.locator('.unit-give-btn').click();
  await tile.locator('.unit-main').click();
  await expect(page.locator('#tab-units .unit-tile').first().locator('.unit-main')).toHaveClass(/active/); // (green while followed)
  // it walks away: the camera goes with it
  const follows = await page.evaluate(() => {
    const id = Number(document.querySelector('#tab-units .unit-tile').dataset.unit);
    const s = settlers.find(o => o.id === id);
    s.x += 200; s.y += 120;
    isPaused = false;
    for (let i = 0; i < 90; i++) update(1 / 60);
    isPaused = true;
    return Math.hypot(camera.x - s.x, camera.y - s.y);
  });
  expect(follows).toBeLessThan(20);
  // the map dragged by hand: it lets go
  const box = await page.locator('#gameCanvas').boundingBox();
  const beforeDrag = await page.evaluate(() => ({ x: camera.x, y: camera.y }));
  await page.mouse.move(box.x + box.width / 2, box.y + 120);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 150, box.y + 160, { steps: 5 });
  await page.mouse.up();
  const after = await page.evaluate(() => {
    const id = Number(document.querySelector('#tab-units .unit-tile').dataset.unit);
    const s = settlers.find(o => o.id === id);
    const before = { x: camera.x, y: camera.y };
    s.x += 200;
    isPaused = false;
    for (let i = 0; i < 60; i++) update(1 / 60);
    isPaused = true;
    return Math.hypot(camera.x - before.x, camera.y - before.y);
  });
  const afterDrag = await page.evaluate(() => ({ x: camera.x, y: camera.y }));
  expect(Math.hypot(afterDrag.x - beforeDrag.x, afterDrag.y - beforeDrag.y)).toBeGreaterThan(1);
  expect(after).toBeLessThan(1);
  expect(errors).toEqual([]);
});

test('the zones sheet keeps Remove and the base border apart; hiring and upgrading stay in the town hall', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  await page.click('#tab-btn-farming');
  const other = page.locator('#tab-farming .sheet-group-other');
  await expect(other.locator('#btn-zone_clear')).toBeVisible();
  await page.click('#tab-btn-units');
  const unitButtonColors = await page.evaluate(() => ({
    give: getComputedStyle(document.querySelector('#tab-units .unit-give-btn')).backgroundImage,
    remove: getComputedStyle(document.querySelector('#tab-units .unit-remove-btn')).backgroundImage
  }));
  await page.click('#tab-btn-farming');
  const styles = await page.evaluate(() => ({
    demolish: getComputedStyle(document.querySelector('#btn-demolish')).backgroundImage,
    removeZone: getComputedStyle(document.querySelector('#btn-zone_clear')).backgroundImage,
    zoneLayout: getComputedStyle(document.querySelector('#btn-zone_post')).flexDirection,
    zoneAlignment: getComputedStyle(document.querySelector('#btn-zone_post')).alignItems,
    repair: getComputedStyle(document.querySelector('#btn-repair-all')).backgroundImage,
    base: getComputedStyle(document.querySelector('#btn-base-zone')).backgroundImage
  }));
  expect(styles.demolish).toContain('frame-red.webp');
  expect(styles.removeZone).toContain('frame-red.webp');
  expect(styles.zoneLayout).toBe('row');
  expect(styles.zoneAlignment).toBe('center');
  expect(unitButtonColors.give).toContain('rgba(39, 174, 96, 0.55)');
  expect(unitButtonColors.remove).toContain('rgba(52, 152, 219, 0.65)');
  expect(styles.repair).toContain('rgba(52, 152, 219, 0.65)');
  expect(styles.base).toContain('rgba(52, 152, 219, 0.65)');
  await expect(other.locator('#btn-base-zone')).toHaveText('Граница базы');
  await expect(page.locator('#btn-base-zone .ic-hall')).toBeVisible();
  await page.evaluate(() => { sides.player.faction = 'demons'; updateUI(); });
  await expect(page.locator('#btn-base-zone .ic-hellgate')).toBeVisible();
  await page.evaluate(() => { sides.player.faction = 'humans'; updateUI(); });
  await page.click('#btn-base-zone');
  await expect(page.locator('#btn-base-zone')).toHaveClass(/\bon\b/);
  await page.evaluate(() => openHallCard());
  await expect(page.locator('#hall-hire #btn-hire-normal')).toBeVisible();
  await expect(page.locator('#hall-upgrade #btn-upgrade')).toBeVisible();
  await expect(page.locator('#tab-units #btn-hire-normal')).toHaveCount(0);
  await expect(page.locator('#tab-units #btn-upgrade')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('the town hall card can hire a unit and upgrade one', async ({ page }) => {
  const errors = await openGame(page);
  await page.evaluate(() => { document.getElementById('seed-input').value = 'hall-hire-upgrade'; });
  await page.click('#play-button');
  await expect(page.locator('#loading-screen')).toBeHidden();
  await page.evaluate(() => {
    isPaused = true;
    window.sim.helpers.clearResources();
    // Keep the starting workers out of the hall's hiring area.
    settlers.forEach((s, i) => { s.x = townHall.x + 90; s.y = townHall.y + i * TILE_SIZE; });
    addFood('berries', 1000);
    stock.wood = 1000;
    updateUI();
  });
  await page.evaluate(() => openHallCard());
  const hire = await page.evaluate(() => {
    const type = getPlayerFaction().units[0];
    return { type, count: settlers.filter(s => s.type === type).length };
  });
  await page.click(`#hall-hire #btn-hire-${hire.type}`);
  await expect.poll(() => page.evaluate(type => settlers.filter(s => s.type === type).length, hire.type)).toBe(hire.count + 1);
  const upgrade = await page.evaluate(() => {
    const { from, to } = getUpgrade();
    return { from, to, fromCount: settlers.filter(s => s.type === from).length, toCount: settlers.filter(s => s.type === to).length };
  });
  await page.click('#hall-upgrade #btn-upgrade');
  await expect.poll(() => page.evaluate(({ from, to }) => ({
    fromCount: settlers.filter(s => s.type === from).length,
    toCount: settlers.filter(s => s.type === to).length
  }), upgrade)).toEqual({ fromCount: upgrade.fromCount - 1, toCount: upgrade.toCount + 1 });
  expect(errors).toEqual([]);
});

test('the town hall card keeps its actions visible in landscape', async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 320 });
  const errors = await openGame(page);
  await page.click('#play-button');
  await expect(page.locator('#loading-screen')).toBeHidden();
  await page.evaluate(() => { isPaused = true; openHallCard(); });
  await expect(page.locator('#building-card')).toBeVisible();
  await page.waitForTimeout(400);

  for (const [width, height] of [[568, 320], [844, 390], [844, 300]]) {
    await page.setViewportSize({ width, height });
    const layout = await page.evaluate(() => {
      const frame = document.getElementById('sheet-frame');
      const bounds = frame.getBoundingClientRect();
      const buttons = [...document.querySelectorAll('#building-card button')].filter(button => !button.hidden);
      return {
        contentFits: frame.scrollHeight <= frame.clientHeight,
        buttonsFit: buttons.every(button => {
          const rect = button.getBoundingClientRect();
          return rect.top >= bounds.top && rect.bottom <= bounds.bottom;
        })
      };
    });
    expect(layout, `town hall card at ${width}x${height}`).toEqual({ contentFits: true, buttonsFit: true });
  }
  expect(errors).toEqual([]);
});

test('the Units tab orders worn gear removed through the existing delayed mechanic', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  await page.evaluate(() => { isPaused = true; });
  const unitId = await page.evaluate(() => {
    const s = settlers.find(o => o.role !== 'pet') || settlers[0];
    s.role = 'worker';
    s.tool = 'axe';
    s.weapon = 'fist';
    s.targetEquipment = null;
    updateUnitsTab(true);
    return s.id;
  });
  await page.click('#tab-btn-units');
  const tile = page.locator(`#tab-units .unit-tile[data-unit="${unitId}"]`);
  await tile.locator('.unit-remove-btn').click();
  await expect(tile.locator('.unit-gear-off .gear-chip')).toBeVisible();
  await expect(tile.locator('.unit-gear-off-item')).toHaveCount(1);
  await tile.locator('.unit-gear-off-item').click();
  const order = await page.evaluate(id => {
    const s = settlers.find(o => o.id === id);
    return { requestedTool: s.targetEquipment?.tool, keep: s.targetEquipment?.keep, tool: s.tool };
  }, unitId);
  expect(order).toEqual({ requestedTool: 'none', keep: true, tool: 'axe' });
  await page.evaluate(id => {
    const s = settlers.find(o => o.id === id);
    s.targetEquipment = null;
    s.tool = 'none';
    updateUnitsTab(true);
  }, unitId);
  await tile.locator('.unit-remove-btn').click();
  await expect(tile.locator('.unit-gear-off .give-empty')).toHaveText('Нечего снимать');
  expect(errors).toEqual([]);
});

test('the settler card says its buttons in plain words, the upgrade cost under its name', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  await page.evaluate(() => {
    game.selectedSettler = settlers[0];
    document.getElementById('selected-bar').classList.add('has-settler');
    updateUI();
  });
  await expect(page.locator('#btn-give')).toHaveText('Выдать');
  await expect(page.locator('#btn-remove-equipment')).toHaveText('Снять');
  await expect(page.locator('#btn-give')).toBeVisible();
  await expect(page.locator('#btn-remove-equipment')).toBeVisible();
  const upgrade = await page.locator('#btn-upgrade-big').evaluate(b => ({ label: b.querySelector('.sel-btn-label').textContent, brackets: b.textContent.includes('(') }));
  expect(upgrade).toEqual({ label: 'Улучшить: Богатырь', brackets: false });
  expect(errors).toEqual([]);
});

test('Craft heads each place with its building and says when it is not built', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  await page.click('[data-arg="tab-craft"]');
  const places = await page.$$eval('#craft-tools .craft-place', groups => groups.map(g => ({
    name: g.querySelector('.panel-heading span').textContent, missing: getComputedStyle(g.querySelector('.place-missing')).display !== 'none'
  })));
  expect(places).toEqual([
    { name: 'Ратуша', missing: false },
    { name: 'Мастерская', missing: true },
    { name: 'Кузница', missing: true }
  ]);
  expect(errors).toEqual([]);
});
