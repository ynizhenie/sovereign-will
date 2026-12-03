import { test, expect, openGame } from './helpers.mjs';

// The colony's sheets (the pre-release audit, 2026-11-30): a settler picked in the Units list is followed by
// the camera; plain words on the small buttons; the zones' Remove and the base's border apart from the
// zones; the town hall's hiring, upgrade and raids as groups; Craft's places headed by their buildings

test('a settler picked in the Units list is followed by the camera until the map is dragged', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  await page.evaluate(() => { isPaused = true; });
  await page.click('#tab-btn-units');
  const tile = page.locator('#tab-units .unit-tile').first();
  await expect(tile.locator('.unit-give-btn')).toHaveText('Выдать');
  await expect(tile.locator('.unit-card-btn')).toHaveText('Подробнее');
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

test('the zones sheet keeps Remove and the base border apart; the town hall groups its hiring, upgrade and raids', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  await page.click('#tab-btn-farming');
  const other = page.locator('#tab-farming .sheet-group-other');
  await expect(other.locator('#btn-zone_clear')).toBeVisible();
  const styles = await page.evaluate(() => ({
    demolish: getComputedStyle(document.querySelector('#btn-demolish')).backgroundImage,
    removeZone: getComputedStyle(document.querySelector('#btn-zone_clear')).backgroundImage,
    zoneLayout: getComputedStyle(document.querySelector('#btn-zone_post')).flexDirection,
    zoneAlignment: getComputedStyle(document.querySelector('#btn-zone_post')).alignItems
  }));
  expect(styles.demolish).toContain('frame-red.webp');
  expect(styles.removeZone).toContain('frame-red.webp');
  expect(styles.zoneLayout).toBe('row');
  expect(styles.zoneAlignment).toBe('center');
  await expect(other.locator('#btn-base-zone')).toHaveText('Граница базы');
  await page.click('#btn-base-zone');
  await expect(page.locator('#btn-base-zone')).toHaveClass(/\bon\b/);
  await page.evaluate(() => openHallCard());
  await expect(page.locator('#hall-hire #btn-hire-normal')).toBeVisible();
  await expect(page.locator('#hall-upgrade #btn-upgrade')).toBeVisible();
  expect(errors).toEqual([]);
});

test('the settler card says its buttons in plain words, the upgrade cost under its name', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  await page.click('#tab-btn-units');
  await page.locator('#tab-units .unit-tile .unit-card-btn').first().click();
  await expect(page.locator('#btn-give .ic')).toBeHidden();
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
